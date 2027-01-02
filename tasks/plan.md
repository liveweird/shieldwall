# Shieldwall — game and engineering plan

Status: living development plan, December 2026. The browser stack is provisionally accepted for M1 in [ADR 001](../docs/development/adr-001-browser-stack.md). The [command engine checkpoint](../docs/development/m1-command-checkpoint.md) records the first authoritative session and clock (S05–S07).

This is the initial design for a solo-developed, noncommercial historical real-time tactics sandbox. The [feature register](features.md) preserves owner requirements and deferred ideas by stable identifier. The [implementation backlog](todo.md) tracks actionable work and [tactical AI design](../docs/design/ai.md) describes the observation-bound opponent. Development began with the [M0 feasibility prototypes](../docs/development/m0-feasibility.md) and has completed M1 and the [M2 first battle checkpoint](../docs/development/m2-ai-skirmish-checkpoint.md). The open-arena scenarios offer complete 12v12 and 40v40 CPU skirmishes with melee combat, virtual groups, leadership, morale and a latched objective. The [S16 ranged checkpoint](../docs/development/m3-ranged-checkpoint.md) starts M3 with individual quivers, physical arrow flight and a mixed infantry and archer skirmish. The [S17 perception checkpoint](../docs/development/m3-perception-checkpoint.md) adds directional personal sight, last-seen contacts, visibility-aware combat and CPU reconnaissance. The [S18 terrain checkpoint](../docs/development/m3-terrain-checkpoint.md) adds terrain elevation, surface costs, wading, and ridge and woodland concealment. The platform and workflow decisions reflect the owner's preferences for macOS development and browser play, single-player AI opponents, and containerized tooling. Windows work is deferred in [L11](todo.md#later-milestones).

## 1. Game vision

Command a small force of early medieval warriors in a physically credible battlefield. A battle is decided by positioning, formation cohesion, discipline, exhaustion, wounds, leadership, limited ammunition and knowledge of the enemy. The player has a freely movable and rotatable perspective camera with continuous zoom from a whole-battle strategic overview down to near one-on-one combat, a responsive tactical interface, active pause and adjustable battle speed.

Each warrior is an individual. The simulation also anticipates individual animals and physical vehicles, each with persistent identity and relevant capabilities. Groups are mutable command arrangements over individuals, with orders and formations. Players can detach archers from a mixed group, combine two lines and assign experienced leaders according to tactical needs. Warriors act on their orders within the limits of their condition and willingness to take risks.

The experience should reward observing terrain, protecting flanks, preserving reserves, controlling distance and deciding when to withdraw. Realism is primarily a simulation and historical-content requirement. The battlefield uses coherent stylized 3D graphics with easily distinguishable warriors, equipment and environmental features. The player should be able to understand why a formation breaks, a shot misses or an order cannot be followed.

### Initial scope

- Pick a narrow Norse-inspired setting within 700–1200, provisionally around 900–950 CE. Use opposing warbands with distinct equipment and colors.
- Begin with spear-and-shield fighters, axe or sword-and-shield fighters, archers and experienced leaders. Equipment, training and condition determine capabilities. Leaders are individuals with expertise.
- Start at 12 versus 12 for gameplay iteration, expand to 40 versus 40 and qualify up to 100 versus 100.
- Three candidate arenas: open coastal grassland, a stream ford with mud and slopes, and a wooded ridge. Reuse an art kit with different tactical geometry.
- Scenarios: meet and force an opposing warband to retreat, defend the ford, and ambush or escape across the wooded area. Offer scenario setup, player-controlled roster selection, AI opponents, victory/defeat and restart with a chosen seed.
- Real-time combat with active pause and adjustable speed, move/face, hold, advance, attack or engage, disengage, rally, fire at will/hold fire, and split/join. Infantry can form lines, columns, shieldwalls, rectangles of a chosen depth and wedges. Loose formation spacing is proposed. [Formation source notes](../docs/design/shieldwall.md#rank-depth-and-the-infantry-wedge)
- Terrain and weather affect movement, visibility and combat. The initial ford uses basic depth-aware wading; advanced mounted crossings and boat/ferry transport are follow-on features. Begin with dry daylight, then add dark, foggy and wet conditions, with snow after the baseline is calibrated. Fire is an environmental hazard that can injure warriors, affect morale, spread through combustible material and damage or destroy structures.
- Tactical UI exposes orders and observable readiness, casualties, ammunition, morale/cohesion and last-seen contacts. Include a diagnostic view of causes for development and tuning.

Campaigns, additional cultures, multiplayer, naval battles, sieges and detailed strategic systems belong to later releases. Horses (mounts and draft animals) and trained attack dogs are the first planned animal types, in a follow-on to the infantry sandbox. Camels, elephants and other species can be introduced with suitable cultures and historical settings. Optional visual and acoustic perception overlays, and delayed command delivery via voice and messengers, are later expansions. The sandbox excludes base construction, building, production and resource harvesting. The setting is grounded in historical human capabilities, with no spells, supernatural powers or magical healing. The planned cultural expansions explicitly include Slavs, Byzantines, Moors, Arabs, Franks and Normans, with historically and geographically appropriate units and titles. Myth 2: Soulblighter and Dawn of War are genre references; Total War provides tactical-selection and ordering inspiration.

### Realism and the play experience

Use real-world units, credible ranges and distributions, individually modeled consequences and explainable behavior. Model uncertainty explicitly. For example, an injured arm affects weapon handling, an exhausted warrior slows down, and a leader can help maintain order but cannot guarantee obedience. A retreat can be a rational response. Active pause helps the player manage tactical complexity. Faster battle speeds shorten the wait during long maneuvers while in-world travel time and combat physics remain the same.

Formation orders specify the spacing, facing and stance a group should try to hold. A separate combat formation preference lets a group preserve its positions or gives individual warriors room to leave the line and engage nearby opponents. Each warrior's actual position, condition and ability to brace determine how well that line works. Wounds can slow a fighter or weaken shield coverage. Casualties and warriors who leave the line can open gaps. Terrain and obstructions can bend, stretch or compress ranks. Closing a gap takes space, time and warriors who can move through it. [Shieldwall design](../docs/design/shieldwall.md#combat-formation-preference).

Arenas should offer meaningful choices between open ground, crests, slopes and lower approaches, with isolated trees, buildings, fences and barricades where appropriate. An elevated position can improve sight, reach or firing lanes and force an opponent to climb into contact. A low fence can protect part of an archer's body while leaving a viable shot. The value of each position comes from the actual slope, footing, exposure, geometry and available routes. Players and the CPU use terrain they know and the contacts their warriors can sense. [Terrain design](../docs/design/terrain.md#tactical-ground-and-cover).

Research data by period and region using archaeological publications, museum collections, historical scholarship and documented experimental reconstructions. Record sources, assumptions, plausible ranges and confidence for weapon properties, protection, movement, stamina, injury, projectile accuracy and formation practice. A historically uncertain value is a hypothesis to calibrate. Avoid assigning uniform ranks or stereotyped equipment across a five-century period. Establish faction-specific terminology during content research, including appropriate roles corresponding to sergeants, captains, generals and other leaders where documented for the specific culture and period.

## 2. Platform and stack

### Recommendation

Build the first prototype as a browser-native 3D game. Modern graphics APIs and a population of 200 make browser rendering a credible approach. The chosen stylized art direction makes the browser approach particularly promising. The initial benchmark will verify tactical readability, animation feedback and simulation/rendering performance on the intended machines.

| Area | Proposed choice |
|---|---|
| Client | Desktop Chrome/Chromium on macOS for current development, play and qualification |
| 3D | Babylon.js, WebGPU preferred, WebGL 2 fallback with explicit quality tiers |
| UI | TypeScript, React for menus, tactical HUD and scenario editing, Babylon for 3D selection and world indicators |
| Build | Vite, strict TypeScript, Node.js 24 LTS as initial baseline, pnpm with a frozen lockfile |
| Physics | Rapier 3D WebAssembly, using geometry queries, swept collisions and controlled character movement in the simulation. Profile before adopting optional physics features |
| Navigation | Baked walkability/navmesh, candidate Recast/Detour-compatible tooling, group routing and individual steering. Validate the library before adopting it |
| Simulation | Engine-independent TypeScript, fixed ticks, adjustable simulation clock and seeded randomness, runnable both in Node and in a browser Web Worker |
| Contracts | JSON Schema 2020-12, generated TypeScript boundary types, Ajv runtime validation, explicit semantic rules and version identifiers |
| Assets | glTF 2.0 / GLB, authored or licensed stylized materials, skeletal animations, Blender batch exports in a tooling container, glTF validation and texture compression |
| Sound | Web Audio with spatial cues based on the player's observations, licensed or original sound assets |
| Persistence | Versioned local scenario files and replay/export files, browser IndexedDB for local preferences and saved scenarios |
| Tests | Vitest, fast-check, Playwright, testing-library for UI, performance fixtures and hardware capture |
| Delivery | OCI images, Compose, GitHub Actions, static production client served by a small HTTP container |

Pin exact compatible versions and image digests during the feasibility and bootstrap work. Node 24 is a supported LTS line. JSON Schema 2020-12 is a suitable interchange contract for our scenario and command formats. [Node release schedule](https://nodejs.org/en/about/previous-releases), [JSON Schema specification](https://json-schema.org/draft/2020-12).

Babylon maintains WebGPU and WebGL support. Its PBR rendering, cascaded directional shadows and glTF skinning provide a practical foundation for historical outdoor games. Rapier offers 3D collision queries and WebAssembly bindings. These capabilities still need to be benchmarked with our content. [Babylon WebGPU](https://doc.babylonjs.com/setup/support/webGPU), [cascaded shadows](https://doc.babylonjs.com/features/featuresDeepDive/lights/shadows_csm), [glTF skinning](https://doc.babylonjs.com/features/featuresDeepDive/importers/glTF/glTFSkinning/), [Rapier](https://rapier.rs/docs/).

### Alternatives and decision gate

| Option | Assessment for Shieldwall |
|---|---|
| Babylon.js / WebGPU | Best match for the requested workflow and browser-based play. Greater responsibility for terrain, animation and content tooling. |
| Unreal Engine 5 / C++ | Alternative with mature world editing, animation, lighting and physics tools, useful if the browser implementation proves inadequate for our gameplay or art requirements. Heavy builds, different rendering support across Mac and Windows, and more complicated strict container workflow. |
| Godot 4 / Forward+ | Viable cross-platform open-source native engine with headless workflows and advanced desktop rendering. More integrated editor and game-specific tooling than the browser approach. |
| Unity / C# / HDRP | Viable native option with substantial game tooling and an established high-definition renderer. Requires an editor, compatible licensing and GPU-host setup. |

Epic's container support remains in beta, and its own GPU-accelerated Linux runtime images target NVIDIA. macOS rendering support also has qualifications for Nanite and hardware ray tracing. Godot supports modern APIs including Metal in Forward+, and headless workflows. Unity HDRP supports modern graphics APIs on desktop platforms. [Epic containers](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-containers-in-unreal-engine), [Epic macOS requirements](https://dev.epicgames.com/documentation/en-us/unreal-engine/macos-development-requirements-for-unreal-engine), [Godot renderers](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html), [Godot headless](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_dedicated_servers.html), [Unity HDRP requirements](https://docs.unity3d.com/Packages/com.unity.render-pipelines.high-definition@17.0/manual/System-Requirements.html).

Before committing to the browser stack, make a representative scene with a shared rig, two or three distinct equipment silhouettes and readable stylized terrain, then scale to 200 visible warriors with moving, attacking and falling animations, lighting, vegetation, projectiles and shadows. Exercise a continuous camera sweep between the whole battlefield and adjacent individual fighters, including selection, terrain avoidance, animation and LOD transitions. Exercise picking, formation navigation, WebGPU, WebGL 2, Rapier and a headless version of the simulation. Assess unit recognition, terrain readability, contact feedback and performance on the reference Mac. Revisit the native candidates and required setup with the owner only if the browser implementation cannot meet the agreed gameplay, readability or performance goals after targeted optimization. Preserve research, source glTF/Blender assets, scenario formats and gameplay contracts even if the rendering stack changes.

### Container workflow

Every development dependency, dev server, compiler, asset processor, linter, test runner and automated browser lives in a container. The existing OS browser is explicitly permitted for interactive game rendering and web-based scenario editing, using its host GPU. It connects to a local container-hosted server. Measure native GPU performance in the host browser.

- Use the existing container runtime subject to a smoke test. Build multi-architecture images for arm64 development and amd64 CI. Pin images and package versions.
- Mount source as worktree and keep dependency, build, shader and asset caches in controlled volumes. Run as an unprivileged user, keep secrets out of images and commits, and bind local services to loopback by default.
- Put development, testing, asset export and production static serving in appropriate Compose services or profiles. Use a single command interface for routine tasks. Avoid perpetual services for one-shot jobs.
- Keep asset authoring in browser-based tools and use containerized batch conversion initially. If a standalone GUI asset editor becomes necessary, evaluate a GPU-enabled Linux container streamed to the browser. Any local standalone installation requires approval.
- Test WebGPU capability and device-loss behavior. Use a secure context, e.g. localhost for development and HTTPS for remote access. Offer a WebGL 2 quality tier where validated. Report renderer and GPU options in diagnostics.
- Pin Playwright and its image together. Use real browser traces in CI and dedicated GPU runs for visual and performance sign-off. [Playwright Docker](https://playwright.dev/docs/docker), [WebGPU availability and security](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API).

The single-player application runs the simulation in the browser. The static server serves code and assets. Multiplayer, accounts, remote databases and infrastructure services can be considered if a later game mode requires them.

## 3. Software architecture

One authoritative world simulation owns individuals, their species and physical capabilities, groups, time, orders, locations, equipment, injuries, environmental conditions, hazard and structure state, and battle outcome. Future animal handling, rider/mount and vehicle/harness relationships also belong to the simulation. The simulation runs identically through its ordinary entry point from the browser worker and headless scenario runner. It interacts with physics and spatial adapters through small typed interfaces.

```mermaid
flowchart TD
    UI[React HUD and input] -->|Orders| API[Versioned command interface]
    AI[Tactical AI] -->|Orders| API
    API --> SIM[Authoritative battle simulation]
    DATA[Validated scenarios and rulesets] --> SIM
    SIM <--> SP[Terrain, navigation and physics adapters]
    SIM --> OBS[Faction observations]
    OBS --> AI
    OBS --> UI
    OBS --> RENDER[Babylon 3D renderer and audio]
    SIM --> REPLAY[Diagnostic event log and replay]
    TEST[Headless scenario runner] --> API
    TEST --> SIM
```

The AI and UI consume faction-filtered observations. The worker holds authoritative simulation state; the main thread renders immutable observations and interpolates transforms. The renderer cannot decide combat outcomes or move authoritative characters. Start with ordinary worker messages and introduce transferable typed arrays for high-frequency snapshots if measured overhead warrants it. The simulation package can have pure rule functions and data-oriented collections, with a spatial index for local queries. An ECS framework, custom engine and additional languages can be reconsidered with profiling evidence.

### Core rules

- Simulation time is integer ticks with a fixed step, initially 30 Hz for evaluation. One in-world second always contains the same number of ticks. Swept queries or substeps handle fast contacts. Rendering targets 60 Hz with interpolation.
- Own the battle clock in the simulation engine. A time controller supports active pause (0×), normal speed (1×), fast-forward (provisionally 2× and 4×), and optionally slow motion (0.5×). Choose higher supported speeds based on measured hardware capacity. The player can change speed during play, with a persistent speed indicator and quick return to normal speed.
- The scheduler converts elapsed monotonic wall time to a fixed number of simulation steps at the selected rate. At higher speeds, execute more fixed-length ticks per real second. Physics step size, AI/perception sampling cadence in game time, weapon timing, reload, injury/bleeding, stamina, morale, weather, fire spread, structure damage and command delivery remain governed by the same simulation timeline. All durations use ticks or in-world seconds. Camera movement, menus and input responsiveness use real time; animation and battle effects follow simulation time.
- Pausing stops every gameplay tick while the camera, selection and order planning remain interactive. Planned orders execute in documented order at the next advancing tick. Record accepted command tick and sequence, keeping replay independent of wall-clock speed. Resume must discard paused wall time and switching rate must never add a surprise interval.
- Cap catch-up work, throttle effective acceleration when overloaded and expose achieved speed or an overload indicator. Preserve fixed tick size and chronological resolution, never skip gameplay ticks. Define behavior for background tabs and system suspension so returning cannot suddenly fast-forward the battle. Headless runs can advance a specified tick count directly, without wall-clock throttling.
- Given the same scenario, seed and tick-stamped commands, outcomes at equal simulation time must agree across supported speed settings and render rates within the same supported build. Include speed transitions, pauses, overload, projectiles in flight, wounds, recovery, fire and future command delivery in the regression suite.
- Stable entity and group identifiers are never silently reused. An individually commandable combatant belongs to exactly one command group. Future mounted, harnessed and handler-directed animals retain independent identities and condition with explicitly defined command ownership for their current role. Associations may constrain movement and control, while remaining distinct from group membership. Atomic regrouping conserves individuals, equipment, wounds, cooldowns and morale. Splits inherit orders and joins choose the resulting order and leadership. Pending orders referencing stale group versions receive an explicit rejection or cancellation.
- Player and AI orders share validation and execution. Distinguish accepted, scheduled, executed, cancelled and rejected states. Make duplicated submissions idempotent and invalid commands atomic. Separate issuance from delivery so future voice/messenger rules can fit without changing every order implementation. The optional player commander character can issue immediate orders to groups within effective voice range and send a physical messenger for other groups. Delivery takes time and can fail if a messenger is intercepted or killed. Apply the same communication rules to the opponent when enabled.
- Use explicit SI units and coordinate conventions across modules (proposed right-handed, Y-up, metres, seconds, radians). Declare order precedence, update phases, randomness and snapshot compatibility in contracts. Resolve simultaneous impacts from a common phase snapshot.
- Record seed, ruleset/content identifiers, command stream and periodic checksums for repeatable scenarios. Target same-build seeded repeatability first. Cross-browser and cross-platform bitwise equality require validation, including all math and physics initialization. [Rapier determinism conditions](https://www.rapier.rs/docs/user_guides/javascript/determinism/).

### Gameplay systems

See the [combat specification review](../docs/design/combat-spec-review.md) for a comparison of the owner-supplied medieval combat proposal with the sandbox and candidate follow-on drills.

| System | Proposed model |
|---|---|
| Living entity | Identity, species, species-appropriate body/physical capabilities, equipment, training, skill, condition, position/facing, behavior and command relationships. Distinct from rendered skin or mesh. Model the initial human rules now and introduce additional species-specific capabilities as the supported animal types arrive. |
| Orders and group movement | Group planner chooses route, facing, spacing and formation slots. Individuals accelerate, turn, avoid obstruction and reform locally. Formation goals may compress or spread at obstacles, with visible commands and reasons for blocked routes. |
| Shieldwall and melee | Physical spacing and shield arcs, weapon reach, angle, readiness, wind-up, contact and recovery. Nearby members maintain a line when able. A flank, uneven terrain or a loss of cohesion exposes gaps. Resolve gameplay hits with geometry and simulation-timed phases synchronized with animations. |
| Ranged combat | Finite carried ammunition, draw/reload/release timing, dispersion sampled at release based on skill and conditions, initial velocity and gravity, terrain/shield/body intersections. Friendly interception is proposed and will be validated. |
| Injury and stamina | Location and severity of wounds, impairments, bleeding and incapacity. Exertion, load, footing and recovery govern sustainable effort. Rest restores stamina, while serious wounds persist through the battle. |
| Morale and leadership | Local threat, casualties, fatigue, cohesion, friendly support and leader proximity/condition affect willingness to fight. Distinct steady, shaken, withdrawal and rout behavior with time/hysteresis. Experience helps communication, recovery and formation reform. |
| Perception | Eye-height line of sight, facing/range, occlusion, light and weather. Friendly observations are shared for the initial command model. Last-seen information has a timestamp. Camera height, position, tilt, zoom, occlusion handling and picking cannot expand faction knowledge. Hidden targets must also be hidden from audio, shadows, cursor targeting, effects and minimap as appropriate. |
| Terrain and weather | Terrain height, slope, traversability, surface, cover and water surface elevation/depth are consistent with visible assets. Mud, wading, rain, snow, fog and darkness change physically relevant variables. Use data-driven presets and calibrate interactions. Navigation must evaluate traversability and cost against the moving entity's capabilities, including future mounts and watercraft. |
| Fire and structures | Authoritative combustion, fuel availability, spread, smoke, heat exposure, burn injuries, damaged/destroyed structures and local morale effects. Terrain, moisture, weather and obstacles affect propagation; update collision, navigation and perception consistently when a structure changes. Fire-aware individuals and AI can avoid danger and retreat using the same mechanics. |
| AI | Hierarchical authored decision-making. A commander selects tactical goals and utility-scored plans; group leaders score feasible actions and maintain commitments; individuals execute through shared state machines and local steering. AI uses the same perception, orders and physical constraints as the player. [Tactical AI design](../docs/design/ai.md). |

Use controlled collision shapes for living characters and shield/weapon/projectile queries. Cosmetic rigid-body or ragdoll effects may be budgeted separately. Reproduce tactical outcomes independently of shader, animation quality and frame rate. A full-force rigid-body simulation of every active limb is a poor starting cost for this scale. Use measured foot placement, animation transitions and contact presentation to make motion convincing.

### Environmental hazards and destructible structures

Model fire as a spatial, time-dependent gameplay hazard. Begin with a bounded scenario containing a combustible timber building, vegetation or other placed fuel, and a scenario-authored ignition source. Use a documented spatial grid or fuel adjacency model, based on simulation geometry and resource budgets. Spread, burning and extinguishment follow fixed simulation time and validated ruleset parameters such as available fuel, material, moisture, weather, wind and separation. Profile hazard update cadence; keep it consistent in simulation time at every speed.

- Warriors exposed to flame or accumulated heat can suffer burn injuries, impairment or incapacitation through the existing injury system. Threat proximity, smoke, perceived danger and casualties can increase fear and cause withdrawal or panic. Movement AI assesses visible, heard or otherwise known danger and can choose safer paths.
- Combustible structures have material, fuel and condition. Transition through intact, damaged, burning and destroyed states as appropriate. Destruction may create rubble or remove cover and open or obstruct a route. Commit changes to authoritative collision, traversability, line of sight and rendered state together. Use bounded, predefined structural damage/destruction states initially; additional structural physics can be added once justified by gameplay.
- Smoke and firelight affect detection, cover and night visibility according to the simulated hazard. Weather can alter the hazard's behavior. Flame, smoke, debris, sound and lighting consume the same faction-filtered observations as other effects. A hidden fire may be observed through actual detectable smoke, glow or sound under the applicable perception rules.
- Record hazard damage, ignition, spread, structural failure and fear events for replay and diagnostics. Validate deterministic resolution for the same inputs, no repeated injury from a duplicated event, and extinguished or exhausted fuel behavior. Use matched tests for exposure, obstacle separation, rain/moisture and wind, panic thresholds, navigation/visibility updates and time-speed invariance.

### Water depth and crossings

Represent water bodies through authoritative terrain geometry, water-surface elevation and depth, with flow/current and bottom/shoreline properties available as the model evolves. Derive local depth in metres from the surface and bed elevations. The same geometry drives navigation and visuals.

| Condition | Traversal rule |
|---|---|
| Shallow water | On-foot warriors can wade if the footing is safe. Speed decreases and stamina expenditure increases with depth, load, current and footing. Formations may compress or lose cohesion. |
| Deeper, mount-crossable water | Where a foot warrior's safe wading capability is exceeded, a suitable horse and rider may cross if the mount's own depth, current, load, condition and footing limits allow it. Other animals or horse-drawn vehicles have their own capabilities. |
| Deep water | Travel between banks requires a suitable boat, ferry or bridge when the available units cannot wade safely. Plan a route to a suitable embarkation point and respect the transport's constraints. |

Set traversal limits as species/locomotion capability and equipment/load parameters calibrated during research rather than a universal depth cutoff. Path planning, locomotion, and AI use the same physical eligibility and cost rules. A mixed group recognizes incompatible crossings, and the player can choose to detour, deliberately split the group or arrange transport. A preview should communicate known impassable terrain and traversal costs under the faction's information constraints.

The first ford needs authored bathymetry, basic wading penalties and blocking depths for infantry. Advanced mounted crossings depend on horse mechanics. Boat/ferry support later introduces explicit embark/disembark/transport relationships, occupancy and mass/cargo capacity, shoreline access, vessel movement/collision and risk from water current or conditions. Passengers retain identity, injury, equipment and group relationships, and cannot move simultaneously as independent ground units while aboard. Depth-dependent eligibility and costs should remain consistent during time scaling and changing environmental conditions. Swimming, emergency immersion, dynamic water levels and more complex current or vessel physics can be assessed as later features.

Test shallow, intermediate and deep crossings, boundary depths, fatigue and travel-time comparisons, mixed group navigation, mounted eligibility, boarding/capacity, unsafe shore access, and collision/rendering agreement. Verify no unit enters unsupported depth through a group order or speed change.

### Animals, mounted combat and draft transport (follow-on milestone)

Introduce animals as individually simulated living entities. Horses, trained attack dogs and subsequent species have their own physical dimensions, collision/locomotion, perception, stamina, injury, fear, training and decision behavior. Reuse shared simulation concepts where their meaning fits. Species-specific values, gaits, locomotion constraints, anatomy, senses, instincts and available actions come from validated profiles and behavior implementations. Human ranks, weapons and formations apply to appropriate entities and capabilities.

The [free animals proposal](../docs/design/animals.md) describes the initial S24 drill, species-aware movement and observation, and compatibility checks for the existing infantry simulation.

The first animal content is horses and war dogs, followed by culturally and historically appropriate camels, elephants or other species. Research use of animals (including attack-dog training and roles), tack, loads and equipment according to the particular period and culture before assigning combatant types or treating a use as historically established.

**Horses and riding**

- Horses can be led, mounted, ridden and dismounted. Horse and rider retain separate identities, equipment, condition and injury outcomes. Mounting/dismounting is timed and validates proximity, availability and eligibility; association changes are atomic.
- Movement while mounted uses the horse's locomotion, load, gait, turning radius, acceleration, footing and stamina. The rider's representation follows the mount. Mounted striking and ranged use, when historically appropriate, have appropriate reach, timing, stability and weapon limitations.
- A frightened, wounded or exhausted horse may change gait, hesitate, refuse, bolt or become incapacitated. A rider may fall or be forced to dismount, including when a mount is injured. If a rider is incapacitated, the horse has its own subsequent behavior. Mount and rider can be separately affected by attacks and hazards.
- Cavalry has realistic spacing, mass, momentum, contact geometry and terrain limitations. Formation and navigation account for larger footprints. A substantial barricade can stop a running horse. Approach, gait, footing, obstacle dimensions and available stopping space govern whether the horse can slow, turn, detour or make contact.

**Draft transport**

- Horses may pull carts and carriages. Treat each vehicle as a physical entity with its own mass, dimensions, cargo/load, condition, capacity and wheel/path constraints.
- Validate attachment and detachment, compatible harness capacity, available animals and roles. Movement/turning uses a constrained hitch/vehicle model, accounting for load, traction, slope, fatigue, obstacles and braking.
- A rider, harnessed animal and vehicle cannot each be assigned conflicting movement commands. A harnessed animal becoming incapacitated or detached changes the vehicle's mobility safely. Cargo and equipment remain accounted for after destruction, loss, regrouping or detachment.
- Vehicles can be obstacles, objectives or transport during a skirmish when appropriate. Include their collision, structure/damage and visibility state in the authoritative world.

The [S26 draft transport design](../docs/design/draft-transport.md) specifies one-horse cargo cart and carriage profiles, timed harnessing, driver group control and matched route trials. The load, handling and clearance values are provisional.

**War dogs**

- Dogs are trained animals, with handler/affiliation, independent identity and condition. Allow handlers to hold, follow, release toward a perceived threat or area, and attempt recall with capability-appropriate orders. Detection may include species-specific sight and hearing later.
- Dogs use their own movement, acceleration, close-combat reach and attack behavior, with injury, fatigue, fear and retreat. Training and handler proximity affect responsiveness and control. Aggression is contextual; wounded, frightened or separated dogs can disengage or ignore commands according to the modeled behavior.
- Dog attacks affect targets via the same contact and injury model with relevant attack profiles. Human and animal AI share the faction-observation restrictions.

The [S27 war dog drill](../docs/design/animals.md#s27-war-dog-drill) uses one authored dog-handler pair per handler, release based on the dog's sight, independent group and dog orders, and matched open and screened trials. Handling, attack and condition thresholds are provisional.

**Integration and testing**

Include stable references for species identity and living entities and represent mount, harness and handler associations explicitly. Model time-scaled transitions, ownership and association invariants so losing a rider/handler/animal never duplicates entities, commands, cargo or equipment. Use the existing spatial, condition, environmental danger and observation contracts. Avoid multiple authoritative position sources for coupled entities. Test occupancy, invalid mount/harness transitions, casualties, movement with load and terrain, dog release/recall including lost handler, and species-specific combat/perception under fog of war, weather and fire. Confirm identical equal-tick outcomes across battle speeds and graphical detail settings. Re-establish population/frame/tick budgets using scenes with both mounted and unmounted combatants, animals and vehicles before committing to a new scale target.

S25 uses timed rider-to-horse associations keyed by individual identity. Groups retain the rider and supply intent. The animal simulation supplies the pair's swept movement, and the rider follows the horse at a seated elevation. The first combat drill compares the same approach in open ground and against a solid barricade. It uses existing one-handed weapon profiles and separate mounted-rider and horse contact geometry. Treat gait, load, transition times and mounted combat adjustment values as provisional gameplay parameters.

### Contracts and data

- Machine-readable schemas for scenario, roster/equipment, ruleset, hazard and structure configuration, time controls, commands and command outcomes, observation envelopes and replay headers. Validate external input once at appropriate boundaries; validate references, physical ranges, finite quantities, same-side membership and other domain semantics in the authoritative simulation.
- Each command has a version, unique identifier, issuer, recipient, ordering information and a discriminated payload. Error codes cover stale identity, unknown target, invalid parameters, prohibited action and other documented states.
- Define examples, invalid fixtures, invariants, generated types and compatibility expectations before implementing a feature that affects an interface. Contract changes and dependent implementation/tests land together.
- Version schemas and rulesets. Early unsupported versions receive a clear rejection. Design explicit migrations once saved user content must survive format changes.
- Scenario manifests specify spawn points, sides, terrain (including water geometry/surface elevation and depth representation) and environmental settings. Culture profiles specify terminology, equipment and animal availability, training and character visuals. Future species profiles specify physical attributes, supported roles, locomotion, condition and behavior capabilities. The shared domain applies physics and behavior. Small authored data sets replace hard-coded faction-specific behavior.
- Future HTTP APIs, if needed, can use OpenAPI 3.1 or later compatible standard. Worker messaging and local file interchange currently need typed, versioned message schemas.

### Proposed repository layout

```text
apps/game/                  Browser application, worker entry, input and HUD
packages/contracts/         Schemas, generated types and boundary validation
packages/simulation/        State, clock, orders, movement, combat and AI
packages/spatial/           Navigation and Rapier adapters
data/                      Rulesets, scenario manifests and content metadata
assets/                    Source and game assets, with license/provenance
tools/                     Headless simulation, validation and asset tasks
tests/                     Integration, scenario, browser and benchmark fixtures
docs/
  design/                  Game mechanics and research notes
  architecture/            Module boundaries, contracts and diagrams
  adr/                     Short architecture decision records
  development/             Runbook, tests, asset pipeline and contribution guide
tasks/                     This plan and actionable backlog
AGENTS.md                  Repository-specific constraints and working instructions
```

Use a small workspace and dependency direction checks. Keep internal code close to its domain, with single ownership of mutable state. Apply SRP and dependency inversion at real boundaries, avoid duplicate rules and keep abstractions proportionate to demonstrated needs.

## 4. Camera, visual direction and content

### Continuous tactical camera

The player can move seamlessly through three useful viewing distances using the same interactive camera.

| Viewing distance | Purpose | Presentation |
|---|---|---|
| Strategic overview | Survey an arena, plan maneuvers and coordinate multiple groups | Entire battle area in view, clear formation footprints, group markers, terrain and known enemy positions |
| Group-level tactical view | Direct a shieldwall, manage flanks, select groups or individual warriors and examine local terrain | Readable silhouettes, ranks, weapons, facing and formation gaps |
| Close combat view | Inspect two opposing warriors and their immediate surroundings, observe timing, shield blocks, weapon reach, wounds and movement | Low oblique perspective, detailed individual animation and equipment, minimal unobtrusive UI |

Use smooth continuous zoom, inverted/adjustable input preferences during usability tuning, pan and orbit controls, and a camera focus that follows the cursor or selected friendly character as appropriate. Provide a quick framing action for the map and for the selected character/group. Adjust pan speed to the current zoom, limit camera height and terrain penetration, and keep selection and issued commands consistent through transitions. The camera remains fully controllable during active pause. Close inspection is observational and does not change the game into direct character control.

The focused battlefield supports WASD for camera-relative pan and Q/E for horizontal orbit. Hover shows the action available under the pointer. Right-click sends a quick move. The explicit planner lets the player edit and preview stops before issuing them, including for courier or voice delivery. The simulation follows the stops in issue order and waits on the current leg if travel or the requested turn is blocked.

Establish near and far limits using the actual first arena and character scale. At the far limit the whole arena and its tactical markers must fit; at the near limit two engaged warriors and their weapons must be clearly readable. Tune intermediate distances and pitch for control rather than picking a fixed isometric angle. Keep zoom continuous without loading a separate scene or changing simulation state.

Fog of war is determined exclusively by the simulation's faction observations, including last-seen data. Moving the camera over a ridge, lowering it behind opposing lines, rotating it or zooming into forest cover cannot reveal unobserved enemies, their current movements, equipment, shadows, combat effects or targeting information. Camera-specific terrain/vegetation fading may improve sightlines to known entities while preserving the authoritative visibility mask. Use the same observation restrictions for map markers, tooltips, audio and effects at every viewing distance. Test zoom and camera movement during pause with obscured enemies.

### Proposed battlefield controls

Use the selection and the target under the pointer to interpret ordinary battlefield gestures.

| Selection | Gesture | Result |
|---|---|---|
| None | Left-click a friendly unit | Select its group |
| None | Left-drag a rectangle | Select the friendly groups whose visible warriors are inside the box |
| None | Shift–left-drag | Rotate the camera |
| One or more groups | Left-click a friendly unit | Select its group |
| One or more groups | Esc | Clear the selection while issued orders continue |
| One or more groups | Left-click open ground | Queue a waypoint |
| One or more groups | Shift–left-drag from open ground | Queue a waypoint at the press position and face toward the release position |
| One or more groups | Left-click an editable waypoint marker | Remove that stop |
| One or more groups | Left-click a visible enemy once | Queue Attack on that target in route order for all selected groups |
| One or more groups | Double-click the same visible enemy | Issue one Charge on that target for all selected groups |
| One or more groups | Left-click a visible mount | Issue Mount when the whole selection can carry out the order |

Selection does not merge groups. Moving several groups keeps their relative spacing at the clicked destination and resolves each group's path separately. Automatic detours are drawn as part of the path to the clicked stop. Waypoint markers identify the stops the player can edit. A genuinely unreachable stop is reported. Use hover and cursor feedback to distinguish selecting a friendly, setting a stop, removing a stop, and ordering an attack. WASD pan and Q/E orbit remain available with either selection state.

The coordinate controls accept an optional arrival heading in degrees for an eligible single infantry group. It applies to the destination or each waypoint added from coordinates. Terrain briefings can list useful destinations as examples for the same Move controls.

An eligible group can use the shared **Charge** command to select a visible enemy. Rulesets with an existing ground charge also accept an exact coordinate destination. Enter the coordinates before selecting Charge, then confirm the destination. A route obstruction can stop the resulting approach.

The target must be visible to the issuing faction and legal for the group. Resolve the attack when its turn in the route arrives, using the group's weapon and perception rules. The queue advances if the target is defeated, ceases to be a valid contact, or the group loses its last usable weapon. Recognize the double-click on the same enemy as one intent so it never submits an Attack followed by a Charge. The timing window and Charge's queue or replacement behavior remain implementation decisions. Directly controlled orders use the normal battle clock. Select remote groups individually for explicit voice or courier delivery.

For the first contextual combat slice, use a provisional 300 ms double-click window. Preserve order when a ground click or a different enemy click follows a pending single click. Discard a pending intent if its selection changes. Attack uses the existing targeted route queue for eligible foot groups. Charge replaces the current order and locks its destination to the target's observed position at execution. The simulation checks visibility again and uses the existing infantry or mounted charge mechanics in rulesets that support them. Verify one Attack after a single click, one Charge after a double-click, ordinary ground movement, whole-selection eligibility, and target loss during pause before releasing the slice.

Attack and Charge icons let the player choose an order before clicking its target. The next valid enemy click issues the chosen order immediately through the same eligibility checks as contextual clicks. Escape cancels targeting and retains the selection. A ground click cancels targeting, and ordinary ground clicks then resume queueing Move. A second click from the same double-click gesture must never issue an extra order when the player chose an explicit target action.

The standard 12v12 Skirmish lets eligible armed foot groups Charge a visible target. Advancing warriors spend stamina to build speed, can lose their run-up when blocked or interrupted, and must recover before charging again. Resolve contact through ordinary battle geometry and weapon rules. Verify one order through the Worker, a physical hit through the flat combat loop, and exact replay. Authored battles and older replays retain their original rulesets.

Contextual Mount uses the exact visible horse under the pointer. The rail selects the nearest eligible horse, and both inputs use the same rider, distance, speed, and reservation checks. A capable rider can inspect the reason an observed horse is unavailable by clicking it. Recheck access and ownership in the simulation. Verify a paused Mount through both visual detail levels, repeat clicks during a queued order, and a click on a distant horse while another horse is eligible nearby.

In the mounted combat and charge trials, an eligible single rider can Attack the selected enemy at a controlled trot. Use the existing horse collision and steering rules, require a weapon long enough to reach past the horse's clearance, and let ordinary melee geometry resolve the strike. Pursue the same enemy while it stays visible. End pursuit on lost sight, dismount, or a replacement order. Double-click Charge keeps its existing impact rules.

The standard 24-actor Combined Skirmish lets mounted riders and infantry share Attack against a visible enemy on foot. Each rider begins pursuing on execution, and each foot group keeps its earlier waypoints ahead of the attack. Check the entire selection before issuing orders and verify the target is still visible on execution. A fresh mounted Attack replaces the rider's earlier pending order. Charge is available when every selected group supports it.

#### Commands and behavior modes

Give controllable units a common set of commands such as Move, Attack, Charge, Guard and Flee. Add commands for unit capabilities, such as Dismount for a rider and Scale wall for troops equipped with a ladder. Arena geometry and objects provide valid targets and routes for these commands. An ordinary Move can lead across a bridge, through a ford or up a connected ramp. Pick the deck with Move or place an ordinary waypoint on it to guide the route. Use the field briefing for scenario-specific instructions on issuing the ordinary orders.

Show the intersection of commands supported by the selected units. Any common command that cannot currently be used by the whole selection stays visible and greyed out, with a reason such as distance to the wall. Use a recognizable icon and an accessible name for each command. A stateful action can occupy one slot, showing Mount while on foot and Dismount while mounted when the corresponding action is shared. Apply the same target and selection checks to contextual gestures and the command rail. A single mount can only accept an eligible rider, so a group click must never assign the same mount to several units. Explain an unavailable action without silently issuing it to part of the selection. Authoritative execution still rechecks availability when the order runs.

Check the entire selection before advertising or issuing a Move. A remote group in a shared selection, a transport transition or a pending regroup can block the order. Recheck the latest observed roster when the player acts. Check every group’s rounded destination against the arena bounds before issuing a shared Move. On ordinary terrain, check each formation’s observed destination slots against the same slope and water limits used by command ingress. When appending a waypoint, apply the prior queued facing changes to those slots. An unavailable waypoint append leaves ordinary replacement Move available when every selected group can move. A single remote group can still draft a route for explicit delivery.

Keep engagement policy visible in a separate mode control. **Engage at will** allows initiative against perceived enemies. **Engage when attacked** allows a response after an attack. **Preserve formation** keeps units in rank during local combat. These settings persist across orders and are independent of mount state and other action toggles. Indicate the current setting or mixed modes for a multi-selection. [Existing formation behavior](../docs/design/shieldwall.md#combat-formation-preference).

For the first engagement-mode slice, apply each preset atomically to the group's initiative and formation preferences where both mechanics are supported. Engage at will allows the group to attack on sight and take checked local steps during an explicit Engage order. Engage when attacked limits automatic initiative to personally observed immediate threats while retaining those steps during explicit Engage. Preserve formation allows attack on sight while keeping ranks fixed. Hold keeps positions fixed in every mode. Keep authored defaults and custom combinations intact. Verify each preset in Guard Trial, including a mixed selection and a paused move queued alongside a mode change.

The playable 12v12 Fog Skirmish uses the same mode control for infantry and archers. Each warrior acquires targets through personal sight. An ally's report does not authorize an attack under these modes. A stationary reactive archer can return fire when they see an enemy draw or aim toward them. The reply can continue through the switch to bow while sight remains clear. A group's authored behavior stays in effect until a preset is applied. Selecting a mode preserves any active Move or targeted Attack route.

The standard 12v12 Skirmish uses personal sight for the three engagement modes while preserving its existing tactical display and manual orders. Hold keeps the selected warriors in place. The active preset controls initiative and makes an explicit Engage order respect the group's formation policy. Preserve the previous standard skirmish rulesets for older replays.

The standard 24-actor Combined Skirmish uses these modes for infantry, archers and eligible specialists on foot. Their own sight determines local targets, including possible bow replies from a stationary archer. The selection waits for a pending regroup or transport change before a mode can be set. A rider or driver retains the preset when returning to foot. Shared Attack keeps its earlier target and movement rules.

The standard 40v40 Skirmish uses the same controls and modes with its existing formation sizes, camera presets, and CPU opening. The hidden and spectator variants keep their prior rulesets. Verify an accepted route, targeted foot Attack and Charge, paired 80-warrior replay, and configured-mode tick time.

For connected-surface waypoints, first qualify an ordinary Move queue for the single walker in Raised Bridge. Carry the selected support on each waypoint, including ground. Validate the projected route before a stop is added or removed, and advance after the walker settles on the current support. Keep the existing single Move and ground-only queues compatible. Verify deck and far-bank stops ordered while paused, elevated markers, and atomic rejection when removing the deck would leave an impassable crossing. Qualify companies separately after the single-walker route.

The Raised Bridge Companies fixture queues the same Move stops for a two-warrior rank. Plan both paths at every stop using the starting formation offsets. Both warriors must reach their slots before the next leg. The company can remove the deck stop when both routes still fit over the ramps. Reject a stop that would leave one warrior blocking the other's path. Keep the original company ruleset for previous replays.

The Raised Deck walker can queue a platform stop and a ground stop at the same map coordinates. Each marker belongs to its selected level. The walker uses the existing shared stair and keeps its reservation while stopped on the steps. Verify route edits and Hold near the upper landing while keeping resting positions inside their supports.

Show **Withdraw facing held** as a battlefield command when the selection shares ordinary foot withdrawal. Use the existing destination coordinates. Apply one relative translation to eligible formations and preserve each group’s facing, including when replacing an active passage plan. Require the authoritative formation footprints for a shared terrain withdrawal. When an older terrain drill cannot publish them, allow individual withdrawals.

Give the draft driver one Harness horse and Unharness slot. Switch the label when the observed attachment changes. Require selection of the driver alone, a visible horse lined up with an owned vehicle, and clear observed access. Explain a pending order or visible obstruction while leaving the draft status and drive controls available. The simulation checks the attachment again when the order runs. An open waypoint draft must be finished or cancelled before Mount or Harness becomes available.

Show Follow dog, Hold dog, Release dog and Recall dog in Battlefield commands when every selected group has an observed handler and dog. A dog out of command range or a pending regroup disables the shared order. Keep the handler and dog panel available to inspect status and condition.

Use one weapon slot for the inspected warrior in Weapon Loss and Weapon Recovery. In Weapon Recovery, an empty hand changes Drop weapon to Pick up weapon. Base the target and disabled reason on visible weapons and observed reach. Keep the ground weapon list for choosing among items. Independent warriors can try to pick up the same weapon and the simulation awards possession once.

Give the passenger Ferry drill a Board ferry and Disembark slot for one selected group. Check observed staging, clearance and both landing capacities before boarding. A docked group can disembark with its current revision after a passenger casualty. Cross and Cancel stay with the ferry status. An occupied shore can leave the group waiting aboard.

In Mounted Passage, one seated rider can queue ordinary ground stops and remove a marker while paused. Use the horse’s clearance for every leg and advance only after the horse settles at the current stop. The existing controls replace the queue with a direct Move, Hold or Charge. A dismount clears mounted stops. Keep the earlier mounted passage ruleset available for replay.

### Tactical HUD

Give most of the playable viewport to the battlefield. Keep time controls and the objective visible, and group selection, movement, and combat actions in one command rail. Put the scenario library behind a single action. Use disclosures for display settings, perception controls, formation editing, regrouping, and the field briefing. On narrow windows, stack the command rail beneath the battlefield and keep controls reachable without horizontal scrolling. The title menu leads to skirmishes, scenario setup, the campaign, and spectator mode.

### Optional perception overlays (later milestone)

Provide separately togglable sight and hearing overlays for selected friendly individuals and groups, usable at any camera distance including active pause. Where useful, display combined coverage for a selected formation while retaining the ability to inspect one warrior.

- **Sight:** show the effective field of view projected onto the battlefield, including directional field of view, eye/head orientation, posture, terrain elevation, vegetation, obstacles, light and weather. Distinguish reliable detection from weaker or peripheral coverage where the model supports it.
- **Hearing:** show estimated directional detection coverage for a specified class of sound (for example footsteps, clashing weapons or a shouted order). Model source loudness, receiver orientation, distance attenuation, obstruction and background masking from weather and battle noise. Hearing can extend beyond visual occlusion; obstacles may attenuate rather than entirely block sound. Coverage is an estimate because detectability depends on the sound source and conditions.
- **Heard contacts:** when a warrior detects a sound without seeing its source, report an approximate contact/bearing and confidence or age according to the simulated observation. A sound alone does not grant visual identification, a precise enemy position or an attackable target.
- **Visibility:** derive both overlays from authoritative perception data and the selected faction's knowledge. Show unobtrusive, distinct shaded contours with clear legends and update them as warriors turn, move or conditions change. Combine appropriate areas for a group without drawing hundreds of individual cones simultaneously. Preserve uncertainty and avoid revealing enemies or unknown obstacles through overlay shapes, sound markers, audio or hover details.

The core perception contract should anticipate typed visual observations and later acoustic observations. Implement actual hearing/detection rules before presenting acoustic coverage. Test side/rear orientation, hill and wall occlusion, open paths, different sound levels, weather masking, group union, zoom and pause, and information leakage when opponents remain unobserved. Reuse this acoustic propagation model when evaluating shouted-command delivery in a later milestone, with separate rules for recognition and command intelligibility.

### Art direction

Aim for a polished, original stylized 3D look. The Settlers, Age of Empires and Northgard are references for the intended degree of character simplification, cohesive art direction and readability from a tactical camera. Use clear silhouettes, simplified geometry, consistent materials and color, attractive lighting, and readable animation. The historical authenticity target applies to unit types, equipment, proportions relevant to combat, weather, terrain and physical behavior.

Build a small representative stylized asset set early. Use one shared human rig, modular period equipment, spear/shield, axe or sword/shield, bow/quiver, walk/run/turn and combat animations, hit and fall reactions, two terrain materials, rocks and vegetation. Give spear fighters, sword/axe fighters, archers and leaders identifiable silhouettes, equipment and visual cues. Use distinct side markings with shape, pattern or optional UI indicators as well as color, including under fog and at broad tactical zoom. Keep character meshes and materials suitable for batching. Maintain consistency between visible equipment, shield coverage, weapon reach, collision dimensions and simulated terrain.

After the CPU route-choice trial, develop one reference arena and a richer Norse character kit in S22a. Voxel Strike combines broad rolling terrain, smaller variations and authored rock ridges with readable passages. For Shieldwall, author pronounced crests, hollows, broken slopes and traversable shelves in the shared heightfield. Check whether terrain elevation changes sight, routes and defensible ground. Inspect the same arena at overview and close range with the spear, axe and bow silhouettes before rolling the look out to more maps.

The S22b warrior redesign starts with the concept sheet for each weapon role. Character appearance follows the warrior’s identity through camera and equipment changes. Vary face proportions, haircuts, colors and beards among neighbors. The art uses grounded caricature with visible faces and layered working clothes. Valheim guides the lean proportions, defined musculature and agile, asymmetric guard. Both cultures and both factions share the Norse spearman’s wiry build at inspection and formation distance. Inspect hands around actual weapons and check the feet during changes of stance. Spears, bearded axes, bows and high quivers read by their outlines. Archers carry the bow low with a soft elbow and the other hand by the hip. The shoulders turn as the drawing hand brings the string to the cheek. Both cultures reuse the fitted Green and Red bodies, including their headgear. The renderer fits the measured equipment for each culture, retains the archer through weapon changes and uses fitted formation models for missing assets. Draped mantles and clasps identify leaders, while shield paint and cloth colors distinguish sides. Northgard and Age of Empires IV inform the degree of simplification and the emphasis on tactics-camera legibility. The [warrior art direction](../docs/design/warrior-redesign.md) records the concept and current model treatment.

Use mesh and animation LOD, shared materials, instancing for vegetation, capped shadow distance, texture compression, animation budgets and pooled effects. Prioritize clear attack, defense, fatigue, wound and rout animations, with readable close-up foot placement, equipment articulation and weapon/shield contacts. Use smooth distance-dependent mesh, animation and marker transitions, and evaluate baked or shared animations for distant crowds. Preserve the authoritative simulation and faction observations across every detail level. Babylon supports texture-baked animations for instancing, with limitations around blending that matter to melee motion. [Babylon animation batching](https://doc.babylonjs.com/features/featuresDeepDive/animation/baked_texture_animations/).

Retain editable asset sources as well as validated runtime GLB. Track source, license, author, attribution, permitted use, scale/rig and version. Validate geometry, texture sizes, animation clips and collision/nav metadata. Use an asset strategy and large-file storage after measuring repository size and agreeing the hosting workflow. [Khronos glTF validator](https://github.com/KhronosGroup/glTF-Validator).

## 5. Quality, engineering and observability

### Verification pyramid

| Layer | What to exercise | Execution |
|---|---|---|
| Unit/property | Tick and time-scale invariance, ordering, invalid command atomicity, regrouping conservation, wounds, reload, stamina, morale, projectile math, fire/structure state transitions, invariants across generated cases | Every change, fast and headless |
| Contract/content | Valid/invalid messages and assets, generated type drift, schema and version compatibility, references and units | Every change |
| Integration | Real Rapier collisions and sweeps, nav/terrain and LoS, structural destruction updates, AI observations, worker round-trip and typed commands | Every change |
| Scenario simulation | Seeded duel, shieldwall vs flank, ford, archery, panic/rout, leader loss, fire and destruction cases, 200-character stress cases and parameter distributions | Focused cases per change, larger sweeps scheduled |
| Browser UI/E2E | Start scenario, selection and orders, pause/resume and speed controls, split/join, hidden enemy behavior, victory/defeat and restart | Containerized Playwright; small suite on each change |
| Real GPU/playtest | Animation/contact feel from close-up, style consistency and unit/terrain readability at every zoom, smooth camera and LOD transitions, weather, GPU frame time, memory, frame pacing, responsiveness | In the browser on the reference Mac at milestone gates |

Use generated sequences for split/join and command validation. Freeze random seeds for reproductions and keep separate held-out seeds for calibration. Prefer stable semantic assertions to brittle frame-exact screenshot comparisons, and compare visual reference captures on controlled hardware. Coverage reports should identify untargeted high-risk logic. Add targeted mutation/fuzz tests after baseline coverage exposes where they would help.

Run statistical trials to compare casualties, fight duration, arrows expended, exhaustion, routing frequency and cohesion recovery across plausible parameter ranges. Keep calibration metrics, historical evidence and game feel in view. Avoid treating a single seeded outcome or a universal win rate as proof of historical accuracy.

### Provisional budgets

Validate against identified reference hardware before making commitments.

- 200 combatants, complete skirmish simulation, multiple groups, projectiles and active terrain.
- Render target 60 FPS at 1080p on reference hardware. Minimum acceptable tier provisionally 30 FPS with clear tactical readability and coherent visual quality. Record p50/p95/p99 frame times and slow frames after a defined warm-up at whole-arena scale, close combat and during repeated zoom sweeps.
- 30 Hz simulation tick with target p95 below 10 ms and p99 below the 33.3 ms interval on the reference machine. Profile AI, perception, physics, hazards and pathfinding individually. Measure achieved fast-forward rates: 2× requires 60 ticks per wall-clock second and 4× requires 120, or about 8.3 ms per step on average before scheduling overhead. Target sustainable 2× at the intended battle scale and qualify 4× by measurement. Verify graceful slowdown under overload.
- Target headless 200-character simulation reproducibility and faster-than-real-time execution. Test 1-minute and longer battles, memory trends across restart cycles, asset-loading times, and input-to-response latency.
- Report browser version, rendering backend, resolution, quality tier, CPU/GPU, fixture and seed with every baseline. Real device measurements are distinct from CI software rendering.

Debug overlays show paths, formation slots, line of sight, attack reach, command lifecycle, condition, morale causes, physics bounds and tick performance. Structured diagnostic events and seed/command replay make failures reproducible. Profile before changing the implementation language or introducing parallel subsystem complexity. Keep gameplay math and state under test when optimizing.

### Continuous integration and delivery

- Use GitHub repository `liveweird/shieldwall` with `master` as the default branch. Branch-based incremental changes, focused commits and documented decisions. Review substantive changes independently, per the owner's agent workflow.
- On change: container build, dependency lock validation, strict type check, formatting, lint, dependency-boundary check, unit/property/contract/integration tests, selected scenario tests, browser smoke tests and production build. Publish test and failure artifacts.
- Scheduled or milestone: full scenario matrix, dependency/security/license review, asset validation, browser matrix, recorded performance runs, packaging and manual tactical playtest.
- Pin dependencies and CI actions. Review upgrades deliberately. Keep third-party licenses and asset provenance auditable. Scan dependency and image vulnerabilities, with agreed severity/exception policy.
- Maintain one reproducible developer entry point, e.g. `docker compose run --rm tools pnpm verify`, and the same checks in CI. Use container logs, exit codes, test reports and small fixtures for agent-friendly diagnostics.
- Update the mechanic spec and interface tests together when behavior changes. Review acceptance evidence and trade-offs before declaring a task done. All artifacts, caches and installs should follow the container boundary.

### Definition of done

Every increment meets its acceptance criteria via the normal game path, handles invalid/edge cases, passes applicable existing and new checks, preserves interface compatibility or documents the change, and updates relevant documentation. The build remains reproducible. New assets have verified provenance and validated imports. Substantive behavioral changes receive an independent review and any performance-sensitive changes include comparable measurements.

Keep a short root README and AGENTS.md as navigation, Markdown designs and ADRs with explicit proposed/accepted/superseded status, generated contract types, and a versioned set of test scenarios. Update the [feature register](features.md) and linked tasks whenever an idea is added or revised, preserving stable identifiers and deferred features. Ruleset research notes include citations and confidence. The backlog is the entry point for implementation work.

## 6. Roadmap

The detailed work queue is in [todo.md](todo.md). The milestones below cover the infantry sandbox and the follow-on work for horses, draft vehicles and dogs. Each milestone ends with a playable or reproducible artifact.

| Milestone | Outcome | Gate | Rough focused effort |
|---|---|---|---|
| M0 — feasibility | Representative browser-rendered tactical scene and 200-character measurements; minimal headless simulation/physics fixture | Stylized unit recognition, supported hardware and measured simulation/rendering capacity agreed, stack decision recorded | 1–3 weeks |
| M1 — command | Containerized project, camera, selection, grouped movement, dynamic groups, active pause, speed controls and headless runner | 12 vs 12 controllable; split/join and time-control regressions pass | 3–5 weeks |
| M2 — first battle | Melee, formations, stamina, injuries, leaders and morale, simple AI and result, and watch-only CPU skirmishes | One arena, complete 12–40 per side battle, disengagement and morale-driven resolution | 5–9 weeks |
| M3 — battlefield | Ranged weapons, physically consistent perception, terrain, weather and fire hazards | Meaningful cover/flanking, no observation leaks, limited arrows, weather effects and a burning/destroyed structure scenario | 6–11 weeks |
| M4 — sandbox and polish | Custom scenario setup, three arenas, period-correct asset kit, sound, tactical AI tuning and 100 vs 100 qualification | Complete repeatable skirmishes, macOS browser GPU and visual sign-off, regression suite and runnable release | 6–12+ weeks |
| M5 — animals and transport | Horses, mounted combat, draft carts/carriages and war dogs | Combined skirmishes, valid associations, species-aware behavior and mixed-population performance | Qualified |
| Later milestones | Advanced water/boats, additional species and cultures, optional perception overlays, voice/messenger commands and campaign | Individually scheduled and validated by backlog task | Estimate when scoped |

M0–M4 total is an exploratory 21–40+ focused work weeks, excluding large asset-production surprises, platform fallback, major redesign or a campaign. Even at full-time effort this is a multi-month project. Part-time work can extend the polished sandbox to a year or longer. Refine estimates after the first working battle. Choose simulation depth by playtest and verify the stylized asset and motion benchmark early. Simplified character art should reduce the content burden; refine estimates after the first asset kit.

The M3 terrain slice now covers infantry wading and detours, weighted slope and footing, plus ridge and woodland concealment. The [terrain checkpoint](../docs/development/m3-terrain-checkpoint.md) records the playable arenas, deterministic replays and measured 200-warrior route and volley workloads. The [coordinated traffic checkpoint](../docs/development/m3-terrain-traffic-checkpoint.md) covers four-group handoffs through two offset gates and the population-cap navigation workload. The [weather checkpoint](../docs/development/m3-weather-checkpoint.md) records the first tick-driven rain and night, consistent fog-of-war, wet footing and a complete weather skirmish.

Ember Meadow adds combustible fuel, wind-driven smoke, burn injuries and fire-induced panic. Players and CPU commanders use observed fire effects to inform movement. The [fire checkpoint](../docs/development/m3-fire-checkpoint.md) records the dry, heavy-rain and moonlit drills.

Timber Gate adds structural failure and changes cover, collision and traversability at the same tick. Factions can take advantage of the breach once their warriors see the cleared ground. The [battlefield checkpoint](../docs/development/m3-battlefield-gate.md) records the open-field, ford, fire and burning-structure scenarios used at the M3 gate.

Frankish Estate introduces the first regional kit and arena outside the Norse drills. Two six-warrior groups per side use the established infantry rules on the west track and around the farm buildings. [Frankish Estate checkpoint](../docs/development/l04-frankish-estate-checkpoint.md)

Frankish Estate Archers puts three Carolingian foot archers in each retinue and compares the shared CPU with a bow-support policy under matched conditions. [Frankish Estate Archers checkpoint](../docs/development/l04-frankish-archers-checkpoint.md)

### Rugged terrain and formation contact

Plan L14 as the next arena slice after the S22b visual review, starting with a wooded gorge and two genuinely different approaches. Cliffs, ravines, hills, dense forests, high banks and dry valleys should change routes, concealment and room to form up. The first map should let a smaller force attempt a defense and use the terrain for an ambush under the existing observation and combat rules. Compare both routes with matched forces before expanding the map set. [Terrain design](../docs/design/terrain.md#rugged-terrain-skirmishes).

L13a trials local fighting after contact in a matched infantry fixture. Formations still organize the group. Individual warriors can adjust within available space, so the line can hold in one place and deform in another. Test that behavior on level ground first, then bring it into the gorge for a follow-up playtest. L14a scopes caves and overhangs separately when they need overlapping geometry. [Shieldwall design](../docs/design/shieldwall.md#local-fighting-after-contact).

L13b–L13e cover engagement stances and automatic self-defense, flank and rear reactions, active shield use and parries, and evasive movement under load. The proposed stances are Attack on sight, Attack when engaged and Remain passive. They govern attack initiation independently of formation and movement orders. L13f and L13g separate the infantry charge from calibration of the existing mounted charge. L13h–L13j cover weapon loss, field pickup and an alternative archer sidearm. Each item has its own acceptance trial. [Combat backlog](todo.md#later-milestones) · [Combat design review](../docs/design/combat-spec-review.md#candidate-register).

The roster playtest identified three separate changes. L15 gives formations a dedicated turn in place. L16 spreads archers' shots across similarly viable targets. L17 varies individual melee timing even while warriors hold their positions. The last two change combat decisions and need replay checks as well as visual review. [Playtest backlog](todo.md#later-milestones).

### Mounted water traversal (L01)

L01 is qualified. The current-aware drill extends the published depth-based ford with static current and bed footing. A mounted pair reaches the bank by tick 440 in still water, tick 443 in moderate flow and tick 500 after the strong-current detour. The still-water archives replay exactly, and both matched 200-warrior marches met the provisional tick budgets. [L01 checkpoint](../docs/development/l01-mounted-ford-checkpoint.md) · [Terrain design](../docs/design/terrain.md#mounted-ford)

### Water transport (L02)

The first drill uses one ferry, two authored landings and one infantry group. Stage, board, cross, disembark and resume ordinary movement in a round trip. In the occupied variant, passengers stay aboard until all receiving space clears. Passengers retain identity and group membership through each atomic transfer. The cargo drill delivers the same identified crate from shore to deck to the far landing. Its carried mass shares the ferry's capacity with the crew. [Passenger checkpoint](../docs/development/l02-ferry-checkpoint.md) · [Cargo checkpoint](../docs/development/l02-ferry-cargo-checkpoint.md)

Reed Shoal adds an authored east channel around water too shallow for the hull. The loaded ferry turns and sails through the waypoints, then reverses the order on the return. [Reed Shoal checkpoint](../docs/development/l02-ferry-route-checkpoint.md)

Quay Fire tests a moored ferry's destruction against clear and occupied receiving ground. The wreck retains its collision footprint and cargo. The crew moves ashore as one group once all landing slots are clear. [Quay Fire checkpoint](../docs/development/l02-ferry-fire-checkpoint.md)

Midchannel Rescue uses an afloat, disabled shuttle and a second ferry with enough spare capacity for the stranded group. The matched trials cover a normal crossing, a clear rescue, and a rescue with an occupied receiving shore. An atomic deck transfer preserves the stranded warriors' group and condition while their supply crate stays with the disabled hull. [Underway rescue design](../docs/design/ferry-underway-loss.md) · [Midchannel Rescue checkpoint](../docs/development/l02-ferry-rescue-checkpoint.md)

Contested Crossing puts a shore fight at the reinforcement landing. A CPU relief operator can recover a stranded group when the observed approach, capacity, landing and remaining time allow it. Ferry loss delays or denies reinforcements. The existing skirmish clock and break rules decide the battle, with only warriors ashore contributing to the steady force. [Contested Crossing checkpoint](../docs/development/l02-contested-crossing-checkpoint.md)

### Additional animal species (L03)

The first L03 drill uses a neutral dromedary. Matched gate widths exercise profile clearance, and a human observer can track how the animal's height and cover affect the faction contact. [Dromedary Yard checkpoint](../docs/development/l03-dromedary-checkpoint.md)

The first working role is civilian water delivery near Fatimid Cairo around 1047. A scripted on-foot handler leads a camel with a balanced pair of water packs between two yards. The narrow route detours, the wide gate admits the loaded camel, and an occupied receiving bay keeps both packs on the saddle until unloading can finish. Further working roles, player handling and combat stay in the L03 backlog. [Nile water delivery checkpoint](../docs/development/l03-water-delivery-checkpoint.md)

### Overnight plan for 1 January 2027, 01:30–09:00 CET

Aim for one playable Tiny Hamlet layout and one reproducible check of why arrows feel weak in mixed combat. [L20a and L20l](todo.md#l20-arena-worldbuilding) and L18 in the [later milestones](todo.md#later-milestones) track the work. L20a is the main deliverable. L18 can run alongside it on the baseline revision and supply evidence for L19.

1. **01:30–02:00 · Capture the baseline.** Record the source revision, check container and browser availability, and isolate the night’s changes from the in-progress art and model work. Capture the original Cliff Hamlet ascent replay and run the existing ranged drill and mixed skirmish as controls. Use the headless runner with `--cliff-hamlet`, `--ranged`, and `--ranged-skirmish`. Put evidence under `test-results/overnight-2027-01-01/`.
2. **02:00–04:30 · Make the hamlet playable.** Add a separate, opt-in Cliff Hamlet layout with one working yard, a well, a fence and a gate. Reuse the L20l well and timber kit where their footprints fit. Give the open approach room to form up and the yard approach more cover with a narrower entry. Drive visible solid props from the scenario geometry used for movement, sight and arrow contact. Keep the original scenario ID and layout stable. [Terrain design](../docs/design/terrain.md#arena-worldbuilding) · [Environment kit](../docs/design/reference/environment/README.md).
3. **02:00–05:30 · Measure arrow effectiveness in parallel.** Start with mixed-battle seed `13116` and adapt the ranged benchmark's single-shot fixture to vary target shield coverage at the same seed, range and weather. Count releases, misses, shield and terrain interceptions, body hits and wounds. The trace retains up to 128 ranged events per faction. Use a qualification-only collector if the event cap prevents complete counts, and label missed firing opportunities or time to incapacity as unmeasured unless the evidence supports them. Save the replay inputs and state what the results support for L19. [Ranged design](../docs/design/ranged.md#arrow-effectiveness-in-combat).
4. **04:30–06:30 · Verify the hamlet’s tactical choice.** Run the same force through both approaches. Show that the gate admits the intended formation or column, that solid props prevent crossings through their footprints, and that sight and arrow contact agree with the visible cover. Check the original ascent replay, the new replay, and close and formation views in the browser. At 06:30, keep the scope to the first yard even if more dressing is possible.
5. **06:30–08:15 · Review and qualify.** Review the new layout and its regression checks independently. Run `docker compose run --build --rm tools pnpm verify` and the focused browser cases for original Cliff Hamlet and the new layout. Save replay results, screenshots and logs. Prioritize a passing playable layout and the matched arrow evidence if a broader check runs long. Record any check that is still running or blocked.
6. **08:15–09:00 · Prepare the morning handoff.** Freeze feature work. Record the playable links or launch commands, how to try the approaches, the arrow results with raw counts, and verification outcomes. Update task evidence in Markdown and mirror the affected Nagare cards. Use the existing L19, broader L20l and model-retirement cards for follow-up work. The accepted Frankish kit shipped as the [Frankish Estate Infantry prerelease](https://github.com/liveweird/shieldwall/releases/tag/frankish-estate-infantry).

The morning review should have an arena the owner can play from both approaches, with matching cover and movement at both camera distances, and an arrow report with counts and any evidence gaps. Keep combat balance changes for a follow-up informed by the report.

The [overnight checkpoint](../docs/development/hamlet-yard-and-arrow-effectiveness.md) records the verified layout, arrow results and reproduction commands.

#### Continuation through 09:00 CET

- Publish the accepted Frankish infantry kit from its isolated L21 candidate after exact-archive checks. Use the existing Norse archer prerelease as the base and verify the downloads after publishing.
- Give Crossroads Inn one playable main road and a stable yard with two fieldstone openings. Verify the same force can reach the junction through both routes, test sight and physical cover, and keep the original Hamlet Yard playtest available.
- Use L18 diagnostics to compare a bounded wait before routine CPU Rally. Keep the trial opt-in, qualify against the same four seeds, and check that urgent orders take precedence and old traces still match. Use the resulting wound observations to scope the first L19 presentation slice.
- Integrate the verified changes on an isolated branch while parallel model work is active. Reserve the final hour for signed-off tests, verified publication and the morning handoff.
- Consolidate the fitted-roster world and combat changes into one static prerelease. Verify the nine retired models are absent, compare independent web builds, and exercise the new routes and combat drills from the extracted archive. [World and Combat Playtest](../docs/development/world-combat-playtest-2027-01-01.md).
- Keep the investigative bow-lane experiment isolated from the playtest. Use the remaining qualification time for native GPU and Worker lifetime checks, hosted CI and the published-package checksum verification.

## 7. Main risks and decisions

| Risk | Early experiment / response |
|---|---|
| Browser rendering ceiling and driver compatibility | Measure a representative 200-character tactical scene. Choose backend and quality tiers based on simulation performance, responsiveness and visual readability. |
| Formation congestion or unrealistic movement | Opposing crossings, U-turns, steep slopes and a narrow ford; inspect compression, oscillation, collisions, recovery and cost. |
| Animation and combat disagree | Duel with contact events at several render rates; tune timing, poses and collision representation. |
| Fire and structure changes invalidate spatial state | Seeded fire scenario with route/cover changes, smoke, injuries and panic. Validate world-state and collision/visibility updates as one operation. |
| Accelerated time overloads the scheduler | Verify equal-tick outcomes across speeds, measure achieved acceleration, and keep UI responsive under load. |
| Emergent fatigue/morale behavior oscillates | Seeded casualty/fatigue/leader-loss/withdrawal scenarios; examine state transitions and distributions. |
| Fog of war leaks enemy information | Hidden AI and player targeting, audio, shadows, projectile tracks and minimap tests, including last-seen snapshots. |
| Historical claims exceed the evidence | Source-based data with uncertainty ranges, comparative simulation and playtests. |
| Asset authoring dominates solo capacity | Simplified modular rig, distinctive period equipment, coherent material palette, early license audit, batch validation and reused terrain assets. |
| Toolchain overhead | One container command per normal operation; small dependencies; no additional native tools without permission. |

Confirm the stylized art/readability benchmark, preferred session length, exact initial historical place/period, and realistic allocation of development time. The proposed historical and numeric parameters are provisional. The Mac feasibility measurements support starting M1 with the selected browser stack. The [feasibility checkpoint](../docs/development/m0-feasibility.md) records measured prototype behavior and outstanding validation, including production game performance.
