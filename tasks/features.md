# Shieldwall — feature register

Status: living inventory of project ideas and requirements. Last updated December 2026.

This file preserves the complete set of owner-stated gameplay, presentation and engineering ideas captured during planning. IDs remain stable. [Plan](plan.md) contains the detailed design and [backlog](todo.md) contains implementation tasks and verification criteria. The [AI design](../docs/design/ai.md) elaborates the proposed opponent architecture. Entries marked later remain part of the roadmap, with implementation details and sequencing subject to review. Milestone and task references are the source for implementation status.

## Game, historical setting and tactical control

| ID | Idea / requirement | Planned delivery |
|---|---|---|
| SW-001 | Indie, solo-developed, noncommercial real-time tactics game named Shieldwall, inspired in genre by Myth 2: Soulblighter and Dawn of War. Focus on combat without bases, construction, production or resource harvesting. | Project principles, M0–M4 |
| SW-002 | Historically grounded setting within 700–1200 CE, initially Vikings/Norse warbands. Distinct unit types, equipment and weapons supported by period- and region-specific research. | S11, S21 |
| SW-003 | Additional cultures and locations, including Slavs, Byzantines, Moors, Arabs, Franks and Normans, with appropriate period-specific terminology, weapons, armor, units, tactics and environments. Frankish Estate introduces the Carolingian retinue and adds foot archers in a matched CPU doctrine trial. | [L04](todo.md#later-milestones), [Frankish Estate design](../docs/design/frankish-estate.md) |
| SW-004 | Sandbox first, with several attractive arenas, an initial roster and skirmish scenarios against AI. Custom scenario setup. Campaign later. | S15, S20, S21, S23; L07 |
| SW-005 | Battles at small-group skirmish scale, up to approximately 100 combatants per side. Test 12v12 and 40v40 as intermediate populations. | S03, S04, S15, S23 |
| SW-006 | Active pause, with camera movement, selection and order planning during pause. | S06–S08 |
| SW-007 | Engine-level adjustable time rate, including acceleration across large spaces; provisional 2× and 4× and optional slow motion. Physics, AI and gameplay timers use the same fixed-step clock at every speed. | S06–S08, S23 |
| SW-008 | Total War-inspired selection, movement and tactical orders in a slightly isometric/elevated 3D view. Hover highlights selectable friendly warriors, left-click selects them, and right-click places a move at the ground or platform under the pointer across supported display scales. | S08–S10 |
| SW-009 | Units are virtual, mutable command groups. Split and join them according to current tactical needs with independent, persistent warriors. | S06–S10 |
| SW-010 | Credible formations and tactics, especially shieldwalls. Orders set preferred spacing, facing and stance. Infantry can set an exact row count or form a historically inspired wedge. During melee, **Preserve formation** holds positions and **Engage at will** lets individual warriors leave ranks to reach nearby opponents. A reorientation order turns a group around its current center while preserving its ranks, spacing and stance. Uneven ground, wounds and missing warriors produce irregular ranks, exposed flanks and persistent gaps. Re-forming takes physical movement, space and time. | S09, S10, S13, S14, S23, L13a, L13c, L15 |
| SW-011 | Leaders with faction-specific roles/titles, improving formation change speed, cohesion, morale and resistance to panic when with their groups. Leadership expertise belongs to individual characters. | S14, S21, L04 |
| SW-012 | Optional player-character commander with immediate voice-range orders; more distant groups may require messengers. Communication takes time and a messenger can be intercepted or killed before delivery. Voice Yard exercises fixed-tick speech. Messenger Gate adds physical handoff, travel and melee interception. | [L06](todo.md#later-milestones), [Voice Yard design](../docs/design/voice-yard.md), [Messenger Gate design](../docs/design/messenger-gate.md) |
| SW-059 | Queue consecutive waypoints during play or pause. The Move and Queue waypoints tools use primary clicks to place stops and primary drags to set facing. Clicking a marked stop again removes it, including in Select after issuing a route or leaving the waypoint tool. Directly controlled routes run with the advancing battle clock. A separate planner previews and edits routes before issuing them, including routes for voice or courier delivery. | [S09a](todo.md#m1--command) |
| SW-060 | Battlefield controls use selection and the target under the pointer. With no selection, left-click a friendly unit to select it, drag a rectangle to select several, and Shift-drag to rotate the camera. With a selection, click a friendly unit to switch, press Esc to clear the selection, click ground to queue a waypoint, Shift-drag from the ground to set a waypoint's facing, click a waypoint to remove it, or click a visible enemy to queue an attack in route order. The gestures replace the Select, Move and Queue waypoints mode buttons for ordinary battlefield commands. | [S09b](todo.md#m1--command), [S12a](todo.md#m2--first-battle), [Control design](plan.md#proposed-battlefield-controls) |

## Realism and combat systems

| ID | Idea / requirement | Planned delivery |
|---|---|---|
| SW-013 | Real-world movement, speeds, acceleration, physical collision, equipment and weapon properties. | S04, S09, S11, S12 |
| SW-014 | Realistic weapon reach, melee timing, ranged effective range and aiming accuracy, ballistics, finite ammunition and real draw/reload times. Archers spread shots across available enemy targets when they have similarly viable shots. Cover, individual sight and firing lanes can still concentrate a volley on the few targets a group can shoot at. The owner reports that arrows feel ineffective in combat. Measure how often shots are released, hit and incapacitate before adjusting balance. | S11, S12, S16, L16, L18 |
| SW-015 | Characters value their lives and take proportionate risks. They can hesitate, refuse, disengage, retreat, panic or rout. Death and injury have tactical consequences. | S12–S15 |
| SW-016 | Stamina, sustained exertion, fatigue, load and rest. | S11, S14, S18, S19 |
| SW-017 | Morale, casualties, leader influence, fear, cohesion, rally and formation breaking. | S13–S15 |
| SW-018 | Realistic wounds, persistent injury, impairments, bleeding and incapacity. Historical human capabilities, with no magical healing or supernatural powers/spells. | S11, S12; game-design principles |
| SW-019 | Terrain influences movement and combat via surface, steepness, mud, vegetation, water and obstacles. Shallow Crossing discovers a traversable ford for friendly traffic coordination. | S09, S18; [L08](todo.md#later-milestones) |
| SW-020 | Weather and environmental conditions, including night, fog, rain and snow, influence movement, stamina, targeting and perception. | S19, L09 |
| SW-021 | Shallow water is wadeable at reduced speed and greater fatigue, subject to depth, footing, load and conditions. | S18 |
| SW-022 | Deeper water may be passable by a suitable mounted warrior when foot units cannot cross; deeper still needs a boat/ferry or suitable crossing. The mounted ford trials compare three current conditions. The ferry drills carry infantry and a supply crate, wait for occupied receiving slots, follow a marked channel around Reed Shoal, and evacuate a moored wreck once the shore is clear. Midchannel Rescue keeps an underway disabled hull afloat and transfers its entire crew to a relief ferry. Contested Crossing adds shore opposition and CPU-led rescue. Ferry loss delays or denies reinforcements. Embarked crews survive the hull failure and contribute to the steady force once ashore. | [L01 checkpoint](../docs/development/l01-mounted-ford-checkpoint.md), [Passenger checkpoint](../docs/development/l02-ferry-checkpoint.md), [Cargo checkpoint](../docs/development/l02-ferry-cargo-checkpoint.md), [Reed Shoal checkpoint](../docs/development/l02-ferry-route-checkpoint.md), [Quay Fire checkpoint](../docs/development/l02-ferry-fire-checkpoint.md), [Midchannel Rescue checkpoint](../docs/development/l02-ferry-rescue-checkpoint.md), [Contested crossing](../docs/design/ferry-contested-crossing.md) |
| SW-023 | Fire causes physical damage/injuries, affects fear and can cause panic and withdrawal. Spread, weather, smoke and firelight interact with the simulation. | S19a |
| SW-024 | Fire can destroy structures, changing physical obstacles, navigation and visibility on the battlefield. | S19b |
| SW-047 | Tactical battlefields include cliffs, ravines, hills, dense forests, high banks, gorges and dry valleys alongside open ground and built cover. Their relief and cover create opportunities for ambushes and outnumbered defenses. Actual shape and placement govern visibility, projectile interception, passage and, when acoustics are available, what warriors can hear. | S17, S18, S19b, S23, S25, L05, L14 |
| SW-048 | Playable vertical battlefields, including a hamlet, a knight's tower and a cliff stronghold reached by a narrow uphill path. Elevation changes navigation, formation, sight and combat. Enterable towers, elevated walkways and overlapping traversable surfaces need explicit 3D connections and cover. Explore rock overhangs and cave approaches as a later arena trial. | S22a, L10, L14a |
| SW-053 | Groups can set Attack on sight, Attack when engaged, or Remain passive. Warriors can defend themselves against immediate threats they perceive when their stance and orders permit it. The setting is independent of formation and keeps Hold and withdrawal effective. Test Attack when engaged as the default. | L13b, L13c |
| SW-054 | Distinguish active shield defense, timed weapon parries and short evasive movement. Test how shield side, awareness, reach, space and actual interception shape defense. Calibrate evasive movement against footing, armor, load, fatigue and wounds. | L13d, L13e |
| SW-055 | Infantry and mounted charge trials should account for approach speed, exertion, effective mass and handling or strength. Test the costs to acceleration, braking and recovery alongside the consequences of valid contact. | S25, L13f, L13g |
| SW-056 | Warriors can lose or drop weapons, then recover eligible equipment left on the battlefield by allies or opponents. Weapons retain their identity and condition through a change in possession. | L13h, L13i |
| SW-057 | Consider a historically appropriate dagger or knife as an alternative carried sidearm for a specific archer roster. Keep the existing sword fallback for standard bowmen. | S16, L13j |

## Camera, visuals, UI and awareness

| ID | Idea / requirement | Planned delivery |
|---|---|---|
| SW-025 | Visually appealing, coherent stylized 3D graphics. References include The Settlers, with Northgard and Age of Empires IV guiding tactical readability, distinctive roles and materials. Warriors should look lean, strong and agile, with angular faces, defined forearms, convincing grips and weight-bearing poses. Use Valheim as the primary reference for physique and movement, with room for grounded caricature. Distinguish factions, leaders, and weapon roles at formation distance, with more detail at close inspection. Carry the in-game Norse spearman’s style across the Norse and Frankish warrior roster at both detail levels. Frankish headgear should read clearly as an iron helmet even in formation. Use the concept sheet as the starting point for each role. Vary faces, hair and beards within each formation, including archers and spear infantry. Give each Green Pike warrior a coherent hair and beard palette at both detail levels. Give archers the concept sheet’s relaxed, one-handed bow carry and a natural draw. Use the owner’s `green_pike.glb` and `green_axe.glb` for Reed Norse spear and axe infantry with round shields. Restore the damaged textures on `green_sword.glb` against the concept sheet for Reed Norse sword-and-shield infantry. Use `green_bow.glb` when a Reed Norse archer holds his bow. Keep each imported Green warrior’s silhouette, colors and role equipment through camera distance changes using a reduced version of the same model. | S02, S03, S21, S22, S22a, [S22b](todo.md#s22b-warrior-model-redesign) |
| SW-026 | Smooth, freely movable, rotatable and tiltable camera, continuously zoomable from whole-battle strategic overview down to near one-on-one combat. WASD pan and Q/E rotate the focused battlefield view, including during active pause. | S02, S03, S08, S22, S23 |
| SW-027 | Readable terrain, lighting, weather, equipment and character motion at overview and close combat. Pronounced irregular relief creates meaningful crests, hollows and approaches. Voxel Strike is a reference for the variation and readability of its terrain. Shieldwall's historical content and gameplay physics drive realism, with simplified stylized models. | S02, S03, S21, S22, S22a |
| SW-028 | Realistic fog of war determined by what actual characters can perceive. Direction, line of sight, terrain, obstacles and conditions govern detection; cameras and all zoom levels respect observation limits. | S17–S19, S23 |
| SW-029 | Optional player-facing sight-range overlay for a selected character or group, showing direction and terrain/obstacle/condition-limited coverage. The first estimate uses the information available to the faction. | [L05](todo.md#later-milestones), [Perception design](../docs/design/perception.md#estimated-sight-overlay) |
| SW-030 | Optional player-facing hearing-range overlay for individuals/groups, accounting for orientation, sound type and volume, terrain/obstacles and context. Sound detection can provide uncertain information. Listening Yard publishes coarse footstep reports and optional coverage for a reference step. | [L05](todo.md#later-milestones), [Listening Yard design](../docs/design/listening-yard.md) |
| SW-049 | Recognizable combat foley across camera distances and time rates. Shield blocks, weapon hits and bow releases should have distinct sounds, and the distant mix should remain audible in a fast-forwarded battle. The revised mix is accepted for the first sandbox, with further refinement deferred. | S22, L12 |
| SW-050 | Preserve the proposed follow-on infantry combat mechanics and calibration questions from the early medieval combat specification in the project. Track explicit exclusions and use the register when scoping future combat work. | L13 |
| SW-052 | Keep the battlefield prominent with a compact tactical HUD and a clear game menu. Put frequently used orders and time controls within easy reach. Offer scenario browsing, display settings and detailed readouts on demand or away from the battlefield view. | S22 |
| SW-058 | Standing melee formations should show individual combat timing. Stagger attack commitments and repeated exchanges while keeping the visible swing and contact feedback aligned with each warrior's simulated strike. | L17 |

## Animals and vehicles

| ID | Idea / requirement | Planned delivery |
|---|---|---|
| SW-031 | Independent animal entities with physical, perception, condition and behavior characteristics appropriate to the species. | S06, S24 |
| SW-032 | Rideable horses, mounted movement/combat, separate rider and mount state, fatigue, wounds and fear. A solid barricade can stop a running horse. Mounted route and contact checks account for the obstacle, the horse's footprint and its gait. | S25 |
| SW-033 | Horses can pull carts and carriages. Physical mass, load, traction and attachment affect transport. | S26 |
| SW-034 | Aggressive trained war dogs that can attack the opposing party, with handlers, species-specific attacks, condition and behavior. | [S27](../docs/development/m5-war-dogs-checkpoint.md) |
| SW-035 | Additional animal types, especially camels and elephants, where appropriate to period and culture. Dromedary Yard exercises neutral movement, clearance and observation. Nile Water Delivery exercises the first working role near 11th-century Fatimid Cairo, with paired loads and an on-foot handler. | [L03](todo.md#later-milestones), [Dromedary Yard design](../docs/design/dromedary.md), [Nile water delivery checkpoint](../docs/development/l03-water-delivery-checkpoint.md) |

## CPU opponent and extensibility

| ID | Idea / requirement | Planned delivery |
|---|---|---|
| SW-036 | Interesting single-player CPU opponent. Proposed hybrid architecture uses commander goals, utility-scored group tactics, individual state machines and shared spatial services. [AI design](../docs/design/ai.md). | S15, S17–S19b, S23, L04 |
| SW-037 | CPU obeys the same physical rules, perception limits, commands, morale, stamina, wounds and ammunition as the player. Tactics can adapt to evolving conditions, animals and transport as features arrive. | S06, S14–S19b, S23, M5 |
| SW-051 | Watch an autonomous CPU-versus-CPU skirmish with camera and time controls, switchable faction inspection and a repeatable seed. The spectator has read-only battle access. | [S15](todo.md#m2--first-battle), [AI design](../docs/design/ai.md#spectator-skirmishes) |
| SW-038 | Campaign builds on complete skirmishes and additional cultures and scenarios. Reed March is the first two-battle checkpoint prototype with outcome-dependent branches. | [L07](todo.md#later-milestones), [Reed March design](../docs/architecture/campaign-save.md) |

## Technology and quality

| ID | Idea / requirement | Planned delivery |
|---|---|---|
| SW-039 | Browser-native game and modern development stack. macOS is the active platform for development, browser play and GPU qualification. Windows play and qualification are deferred. | S01–S04, M0, S23, L11 |
| SW-040 | Strictly containerized toolchain, automated tests and build infrastructure, with explicit exception for the existing host browser rendering the game and browser-based editing. Standalone local installations require the owner's approval. | S01, S05, S23 |
| SW-041 | Modern development workflow, GitHub repository and master default branch, reproducible builds, pinned tools/containers, CI and suitable independent review. | S05, S23 |
| SW-042 | Modern quality controls, test pyramid, unit/property/contract/integration tests, headless scenarios, browser tests, performance profiling and real-device playtests. | S03–S07, all feature tasks and gates |
| SW-043 | Healthy software design, DRY, SRP, SOLID, dependency boundaries and authoritative simulation, with abstractions sized to actual need. | S05–S07, review throughout |
| SW-044 | Contract-first APIs using appropriate modern standards, versioned data/messages, validation, generated types and compatibility checks. | S06–S07, all feature contracts |
| SW-045 | Documentation understandable to both humans and agents, including historical source evidence, mechanics, architecture, decisions, contracts and development workflow. | Every milestone, S05, S21, S23 |
| SW-046 | Preserve all owner-proposed ideas in a durable feature register and development backlog. | This file, repository AGENTS.md |

## Maintenance

- Record new owner ideas with the next stable SW identifier and a delivery milestone or later backlog ID. Record changes to an existing idea under its existing ID.
- Update the detailed plan and relevant task or add a new task for each actionable feature. Keep requirements visible when they move to a later milestone.
- Distinguish owner requirements and requested future ideas from proposed defaults such as exact periods, numeric performance targets, provisional speed presets, arena selections and the specific AI strategy. Confirm major decisions at the relevant milestone.
- When a feature is completed, record evidence through its linked implementation task and milestone acceptance criteria. The register remains a record of the feature even after completion.
