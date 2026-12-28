# Shieldwall — tactical AI design

Status: S15 baseline, S16 ranged tactics and S17 line-of-sight reconnaissance implemented. The first opponent uses authored utility decisions and the same command and simulation rules as the player. Environmental responses are integrated during the remainder of M3. Later extensions are tracked in the [feature register](../../tasks/features.md) and [implementation backlog](../../tasks/todo.md).

## Goals

The CPU opponent should play like a plausible commander of a small early medieval force. It must coordinate groups, exploit terrain and opportunities, use leaders and reserves, value its warriors' lives and occasionally make imperfect decisions based on incomplete information. Individual fighters retain agency and condition-dependent reactions on both sides.

AI must issue normal tactical orders through the same command interface that the player uses. It receives faction observations, including last-seen contacts and later uncertain heard contacts. Its reasoning cannot consult unobserved enemy state or use a different physics model. The authoritative simulation determines whether an order can be executed and how the individuals respond.

## Approach

Use hierarchical, deterministic, authored decision-making in the simulation's TypeScript package.

| Layer | Responsibility | Technique |
|---|---|---|
| Commander | Pursue scenario objectives, assign roles, choose an overall tactical plan, commit reserves, reassess and withdraw | Small set of tactical objectives and utility-scored plans |
| Group leader | Coordinate orders, formation, local maneuver, protection, engagement, spacing, rallying and disengagement | Utility-scored feasible actions with task lifecycle and commitment |
| Individual warrior | Carry out intent, choose targets, maintain local spacing, attack or defend, respond to exhaustion, wounds and fear | Composed state machines, priority rules and local steering |
| Spatial systems | Route selection, obstacle avoidance, formation placement, line of sight and contact | Shared navigation, physics queries and simulation rules |

A utility system evaluates feasible choices using normalized factors and weights. Examples include tactical opportunity, objective progress, friendly support, fatigue, cohesion, anticipated travel time, terrain, enemy uncertainty, ammunition and expected danger. The action with the highest suitable score becomes an order. Use minimum commitments and switching margins to keep groups from alternating between equally attractive actions every tick. A threat or major order outcome may justify reassessment.

The individual layer handles locomotion, attack cycles, retreat and other concurrent concerns using a small number of explicitly owned state machines. Condition affects which behaviors remain possible. A warrior advancing in a shieldwall can maintain spacing, prepare a weapon and accumulate fatigue at the same time. Define authority and arbitration between survival, current orders and local combat in the shared domain.

Candidate actions should be small and inspectable. Keep tactical action selection in project code. Use established navigation/physics libraries behind spatial interfaces, as planned, for geometric operations. Start with a simple rule/utility implementation and introduce a dedicated behavior-tree or planning library only if maintaining the actual behavior becomes difficult. Deep learning, reinforcement learning and runtime LLMs are not required for this first opponent. They may be evaluated with headless scenarios if a concrete later need emerges.

## S15 implementation

The commander consumes only a detached faction observation and bounded previous state and command feedback. The session evaluates it on tick 1 and every ten ticks thereafter. The overall plan is assessed every thirty ticks, with immediate local safety overrides at the next evaluation. Each group evaluates six actions: hold, advance, engage, form, withdraw and rally. Group actions have a ninety-tick commitment and a 0.15 score margin, except when the current action loses feasibility, an order fails, a target is lost, the group changes revision or participation, or local safety requires reassessment.

The largest available group is the frontline. Other groups wait until friendly contact, damage or retreat pressure releases them. Each group selects a local cluster of visible conscious enemies. A released reserve may favor a nearby unbraced enemy if it is within six metres of the closest contact's distance. Approach, withdrawal and formation corrections check the known static route or formation geometry. Engagement checks each warrior's physical weapon reach and facing against visible enemy poses. The shared melee rules determine actual attacks, fatigue and impacts.

A group's conscious roster contributes to mean morale, stamina and steady fraction, while the movement roster determines its spatial footprint. Pressure within seven metres can prompt withdrawal if fewer than half of its conscious members are steady, mean morale is below 0.4 or mean stamina is below 0.2. A safe group rallies until at least 75% of its conscious members are steady, mean morale reaches 0.65 and mean stamina reaches 0.5. Nearby threats and living routed opponents still affect safety. The session records up to 128 recent decisions with feasibility, normalized utility values, chosen action, commander plan, commitment tick and associated ordinary command ID.

These thresholds and the objective's fifteen-second grace interval are provisional game calibration. The initial CPU uses local group approaches and opportunistic reserves. Coordinated flank routes, richer tactical objectives, terrain and environmental reaction, difficulty and large dense navigation remain scheduled for subsequent milestones. The [S15 checkpoint](../development/m2-ai-skirmish-checkpoint.md) records complete seeded results and performance.

## Spectator skirmishes

The browser offers 12v12 and 40v40 versions of the seeded open-arena skirmish with both factions assigned to CPU commanders. Each commander uses its own observation and the ordinary command lifecycle. The all-visible arena shows both armies. Switching the inspected faction exposes that faction's group orders and condition at the current tick. The spectator controls the camera and clock, and can restart from the authored seed. [Worker protocol](../architecture/battle-protocol.md#worker-protocol-and-observation).

## Example decision flow

The AI commander has a spear shieldwall, bowmen and a small reserve. Its objective is to hold a ford.

1. Observe the ford, known terrain, friendly state and visible hostile movement.
2. Assign the shieldwall to deny the crossing and bowmen to a protected position.
3. Consider alternatives for the reserve, such as reinforcement, flank protection or preserving it for withdrawal.
4. Score feasible alternatives based on opportunity and risk. Commit to one for a meaningful time.
5. Issue explicit commands. Individuals execute them inside the shared engine rules.
6. Reassess upon crossing, casualties, significant loss of cohesion, emergence of another threat, leader loss or command failure.
7. Withdraw or rally as appropriate when holding the objective is no longer viable.

A tired shieldwall with depleted ammunition support and poor cohesion may assign a higher value to orderly withdrawal. A well-supported force with a visible exposed enemy flank may choose a maneuver. The result remains contingent on actual terrain, time, perception and individual condition.

## State, perception and orders

- Maintain a faction knowledge view with observed entity/formation estimates, timestamps, uncertainty and known terrain. Last-seen positions age. Heard contacts are uncertain and become available when acoustic perception is implemented.
- Use only the filtered observation contract for opponent decisions, including route selection where hidden obstacles or enemy presence would influence planning. The simulation enforces actual collision and traversability when an order is attempted.
- Tactical plans can use group roles such as front line, missiles, mobile reserve and flank guard. Assign dynamically using capability, training, condition and opportunity. Split and join through validated player-equivalent commands.
- Use clear objectives and task start/progress/success/failure states. Handle blocked routes, lost targets, exhausted ammunition, ineffective attacks, casualty losses and changes of group membership.
- Keep a configurable commitment interval, plan-change cost and emergency overrides. De-escalate or withdraw when the situation requires it. Noncombatants, animals and transported passengers obtain only applicable decisions/actions.
- Leader experience may improve reaction and coordination within historically grounded rules. Once delayed communication is enabled, commanders and subordinate leaders operate through the same voice/messenger constraints as the player, with knowledge and orders localized as the communication model permits.

## Timing, performance and reproducibility

Run decisions on simulation time. Initially evaluate higher-level plans about once per in-world second, group decisions several times per in-world second, and individual reactions/locomotion according to their normal simulation cadence. Treat these rates as benchmarkable starting points. Event-driven reevaluation can respond to important changes with a deterministic order.

Spread nonurgent work over ticks and use local spatial indices, cached known-terrain path costs and bounded candidate scoring. Benchmark the 200-combatant scenario at normal and accelerated speed. Keep deterministic tie-breaks and seed-controlled variation. The same seed, observations and commands at equal simulation ticks should produce the same AI outcomes within a supported build.

## Difficulty and variation

Tune tactical competence through decision horizon/candidate set, coordination and reaction delays, willingness to commit reserves, sensible uncertainty and doctrine parameters. Difficulty should still respect the same movement, visibility, ammunition, morale, injury and command-delivery rules. Distinguish human character skill/training from the opponent's decision policy.

Add variation between commanders through historically plausible tactical preferences, scenario objectives and seeded choices within similarly scored alternatives. The player should be able to understand the enemy's broad intent based on what they observe. Detailed decision trace data belongs in development diagnostics.

## Incremental delivery

1. **S15, M2:** basic commander objective and group roles, hold/advance/engage/disengage/withdraw plans and shared individual behavior, complete battle outcome against a CPU opponent.
2. **S16–S19b, M3:** adapt to ranged weapons, ammunition, real observations, cover, flanks, terrain/water, weather, fire and destruction; verify AI cannot exploit hidden information.
3. **M4:** tune reserves, flank and screening behavior, morale response and graduated difficulty against representative scenarios; record headless metrics and observed play quality.
4. **M5:** extend feasible decisions for mounts, draft transport and dogs, with the individual and group constraints from their profiles.
5. **Later:** add doctrine tailored to new cultures, uncertain auditory intelligence, voice/messenger command delivery, watercraft and campaign objectives.

## Verification

- Unit/property tests check feasible-action filtering, score monotonicity where justified, tie-breaking, commitment, priority arbitration and valid state transitions.
- Contract tests check that AI produces the same legal order types as the player and only receives allowed observations.
- Integration tests exercise actual routes, perception, hidden enemies, failed orders, ammunition exhaustion, morale changes, leader loss, and blocked or destroyed terrain.
- Scenario fixtures cover holding a ford, defending ranged troops, identifying a flank, keeping a reserve, avoiding fire, retreating under pressure and recovering cohesion.
- Same-world paired tests change exclusively an unobserved enemy fact. The AI must behave identically until observations or actual effects differ.
- Headless seeded tournaments over scenarios and variants measure objective completion, casualties, ammunition use, runaway decision oscillation, blocked orders, fight duration and fairness. Avoid calibrating exclusively for win rate.
- Decision traces record the tick, observed inputs, feasible alternatives, score breakdown, chosen action, commitment and eventual command outcome. Use them for tuning and reproducible regression failures.
- Verify equal-tick decision outcomes at pause/normal/accelerated speeds and measure planning cost during 200-combatant stress runs.

S16 adds the Shoot action to ranged-capable observations. The utility checks friendly ammunition, a visible conscious target within the practical aiming envelope, and a conservative firing lane through known terrain and observed friendly bodies. Existing movement, close engagement and safety decisions drive switching, regrouping and retreat. S15 observations retain the original six candidate actions. See the [ranged design](ranged.md).

S17 derives local melee and ranged opportunities from faction-visible contacts and the owned warriors' individual sight estimates. The authoritative combat frame remains the final authority for personal targeting. A group can reconnoitre a recent remembered location using an ordinary move order, then explore from its own position and facing using known terrain routes. The commander preserves committed reconnaissance movement while no new threat or safety decision changes the plan. Recent investigation records are bounded and remembered contacts never count as current threats or targets. See the [perception design](perception.md).

In the M4 full-strength matrix, every CPU-owned bow group finished with its full quiver count, and the Ford player opening rejected eight Hill moves as impassable terrain. Use these seeded cases to calibrate dense-formation fire and route selection. Keep the existing personal sight and friendly lane checks in the verification cases. [CPU matchup evidence](../development/m4-sandbox-preview.md#full-strength-cpu-matchups).

In three player-opening cases, the first friendly obstruction vetoed the whole bow group after at least one earlier candidate lane cleared the CPU check in 303 decisions. Use those cases to verify individual firing eligibility and screening. The eight Ford move submissions also exposed a difference between two valid geometry views. Route search used current positions, and command ingress rejected the intended formation's destination footprint. [AI diagnosis](../development/benchmarks/m4-sandbox-ai-diagnostics.json).

New sandbox Ford battles use weather v2. A fresh CPU advance or reconnaissance move checks the observed own-group destination slots against the same terrain predicate as command ingress. The route query still evaluates the current movement formation. In the seeded 100-versus-100 comparison, the first invalid move became an executed formation order, and eight rejected CPU orders fell to zero. [Ford qualification](../development/m4-sandbox-preview.md#ford-destination-preflight).

## Dense-formation shooting

New Timber Gate sandbox battles use the screened archery ruleset. Shoot remains a standing group order. The CPU may choose it when one archer has a viable lane to a personally visible target through known terrain and past friendly figures. Individual draw and release checks belong to the shared ranged system for both factions.

The archer can select a farther visible target when known obstacles block the nearer one. An ally screening the selected target delays the draw. Each draw or release phase checks friendly obstruction from a shared pre-turn pose snapshot. A screened release enters recovery and preserves the arrow. Seeded dispersion and swept flight resolve actual contact, including possible friendly impacts.

The formation qualification exercises wide and deep Reed openings in daylight and heavy rain. The Hill CPU released 148–236 arrows across the four screened cases. The legacy controls released zero Hill arrows. All eight matches drew and replayed exactly. [Timber Gate qualification](../development/m4-sandbox-preview.md#timber-gate-screened-archery).

## Advance under observed archer threat

The Cover Route Trial enables a provisional route policy. The CPU compares the normal route to two approaches around the nearest known obstacle that interrupts the direct formation sweep. It checks each approach with the same known terrain navigation used for normal orders. It samples nominal arrow lanes from currently visible ranged contacts to the proposed path. Travel distance and the sampled length exposed to those lanes determine whether a detour is worthwhile.

The group follows its chosen waypoints using ordinary move orders. It can finish a committed route after the building hides a contact. An arrived movement result for the current command advances the route. Failures, roster changes, sustained blockage, imminent combat and safety priorities can end the commitment. When the faction has no visible archer contact, it uses the usual approach policy. [Cover Route Trial](../development/m4-cover-route-checkpoint.md).

## Ferry rescue in the contested crossing

Contested Crossing gives the CPU an assigned relief operator and an authored approach. It checks observed wreck and crew status, relief authority and capacity, route and landing clearance from current observations, and time remaining. The operator and stranded group issue ordinary ferry orders, with each step gated by observed state and command feedback. Shore groups continue their own engagements while the rescue is in progress. [Contested crossing](ferry-contested-crossing.md#cpu-rescue).
