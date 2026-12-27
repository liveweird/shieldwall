# Free animals in the skirmish simulation

The S24 yard and fire exercises place a free horse and dog in an arena with terrain, cover and fire. They demonstrate independent movement, personal perception, fatigue, fear, persistent injury and recovery of composure. Use the provisional size and gait values below for continued calibration. Historical working roles and loaded movement belong to the later riding, transport and handling trials. [Playable drills and verification](../development/m5-free-animals-checkpoint.md).

## Scale and gait references for the free-animal drill

Start the horse model at 1.32 m at the withers. Rúnar Leifsson reports estimates of about 1.24–1.43 m for 19 measured horses from Viking Age Icelandic burials. Oslo's Historical Museum gives a comparable size for the horses in Norwegian ship burials. These are archaeological samples selected by burial practice. [Leifsson, Icelandic burial study](https://opinvisindi.is/items/05ab2ab9-83f9-45ef-baa7-94dee3910f97/full) · [Historical Museum, horse finds](https://www.historiskmuseum.no/english/exhibitions/exhibitions-archive/horsepower/ancient-horses-in-myth-cult-and-war/index.html).

Start the dog model at 0.55 m at the withers, with a medium-large silhouette. Leifsson describes one Icelandic dog estimated at 0.53 m. Christopher Nichols places two Swedish Viking Age dogs from Prästgården in the 0.60–0.69 m range and documents wider size variation at other sites. Keep size and build as profile values so future scenarios can represent that variation. [Leifsson, Icelandic dog measurement](https://opinvisindi.is/server/api/core/bitstreams/0b71b785-9532-4ef8-b7d9-d8282260c62b/content#page=189) · [Nichols, Prästgården dogs](https://doi.org/10.1017/eaa.2023.40).

For the first horse model, modern Icelandic tour horses provide a conformation reference. The study reports means of 1.38 m at the withers, 1.45 m from shoulder to hindquarters, 0.37 m between the shoulders and 0.49 m between the points of the pelvis. Scaling those proportions to the provisional 1.32 m height gives a torso length near 1.39 m and shoulder and pelvis widths near 0.35 m and 0.47 m. Use them as rig dimensions to check at rest and in gait. [Icelandic tour horse conformation, table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC12180175/#Tab2).

A modern Labrador conformation study reports mean trunk lengths of 0.62–0.65 m and mean chest widths of 0.22–0.24 m across the female and male groups, with mean heights of 0.51–0.55 m at the withers. Use about 0.64 m of trunk length and 0.23 m of chest width as a starting point for the medium-sized dog rig. Set each species' collision envelope after measuring its widest animated poses and testing clearance through the same gate. [Labrador morphometry, table 2](https://seer.ufu.br/index.php/biosciencejournal/article/download/26496/17137/126859#page=3).

Use modern gait measurements as calibration for the first unloaded walk and trot. A Warmblood treadmill study covered 1.1–2.1 m/s walking and 2.5–5.8 m/s trotting. Carr and colleagues used 0.9–1.2 m/s walking and 1.8–2.6 m/s trotting for Border Collies and Labrador Retrievers. Start the level-ground drill at 1.5 and 3.0 m/s for the horse and 1.05 and 2.1 m/s for the dog. These four simulation values are provisional. [Equine gait study](https://pubmed.ncbi.nlm.nih.gov/21059056/) · [Canine gait study](https://doi.org/10.1371/journal.pone.0145396).

Qualify each gait on dry, level ground over ten simulated seconds. The path length and stance changes should agree at the same tick at 1× and 4×. Use the same dimensions for visual rig placement and simulation clearance checks. Add the separate slope, wet ground and fatigue trials from the verification sequence below.

## Authority and observation

The battle schema defines `Scenario.animals` and `FactionObservation.animalContacts`. The `m5-free-animals-v1` ruleset inherits the terrain, weather and fire rules. Each initialization has an entity ID unique across humans and animals, a validated profile ID, position and facing. The session validates the combined population at initialization and owns a separate authoritative collection for animal pose, motion, activity, condition and fear.

The provisional policy is that unhandled animals contribute no sight to either faction. They use personal sight to choose their own actions. A faction publishes a contact only after its warriors see that animal. The contact carries species, observed pose, readable activity and observation tick. Loss of sight freezes that record until reacquisition or restart. The renderer uses current contacts for models and dated memory for last-seen markers.

Register free animals as neutral bodies. The first drill uses static cover, two human observer factions, disabled CPU tactics and the ordinary time limit. Its injury exercise uses fire. Decide whether animals become passive targets for existing melee and projectile geometry before expanding the drill to combat. Later mounting, handling and harnessing use explicit associations that reference the same identities. An active attachment gives each participant one movement authority and preserves its own condition. Future acoustic contacts may describe an uncertain sound without exposing a visual identity or exact pose.

Pin the species profile data to the ruleset that enables animal initialization. A recorded scenario references the profile ID and the existing ruleset field. Each profile supplies its own validated dimensions and condition parameters. A ruleset-gated `finalAnimals` snapshot in the diagnostic replay verifies hidden state at the terminal tick. Keep that snapshot on the replay side of the battle protocol. Retain the earlier ruleset shapes and build identities for prior recordings.

## Physical behavior

- Give each species its own body clearance, gait and exertion limits, traversal profile, eye and target sample heights, and facing limits. Parameterize the existing movement and sight queries where they assume human geometry.
- Use one occupancy and accepted-sweep policy for mixed bodies. Start with circular footprints and the sum of each pair's radii. Include incapacitated bodies in clearance checks. Preserve infantry transaction order, then process animals in stable ID order against tick-start occupancy and previously accepted sweeps. Keep friendly gate reservations specific to infantry. Reuse shared terrain traversal and bounded routing with cache keys that distinguish layout and validated profile. Faction route previews use observed information. Authoritative obstruction can block movement without identifying a hidden body.
- Advance condition and behavior on authoritative ticks. Charge exertion once for accepted movement and sample heat along the accepted path. Apply new injury once. Update fear from perceived hazards, felt exposure and injury. Let the updated fear change subsequent movement. Use species condition and activity transitions for falls and incapacity.
- Start the drill with bounded deterministic roaming, hazard avoidance, flight and rest. Set a provisional ceiling of 200 combined actors for mixed fixtures and measure 24-, 80- and 200-actor workloads before setting a larger budget.

The session's warrior separation and Rapier shapes currently assume human clearance. Parameterize the physical queries alongside terrain traversal so that planning and actual movement agree. Set body width, capsule dimensions and sight sample heights explicitly. Establish height at the withers independently from clearance. Size the first conservative footprint from the entire rig's swept extent, including turns. If that model rejects useful passages in the gate exercise, qualify an oriented footprint against the same recorded inputs. [Session movement](../../packages/simulation/src/session.ts) · [Rapier queries](../../packages/simulation/src/rapierSpatial.ts).

Share fire intensity and exposure sampling with the existing environment. Apply species condition and fear rules in the animal subsystem. The existing humanoid exposure adapter expects a living warrior and its sight observer. Add the separate animal path at that boundary, and keep animal eyes out of faction visibility unions. [Fire model](../../packages/simulation/src/fire.ts) · [Exposure adapter](../../packages/simulation/src/fireExposure.ts).

## First acceptance fixtures

| Fixture | Expected evidence |
| --- | --- |
| Dry level lanes | Each species walks and trots from rest. Compare distance, acceleration and end state at equal ticks. |
| Constrained crossing | Try the same gap and approach with the horse, dog and an infantry warrior. Choose the gap width from the validated body clearances and check that all accepted movement has enough space. |
| Occluded animal | Move a visible animal behind cover and back into view. Check that the faction's last-seen tick and pose freeze while the authoritative animal continues moving. Compare rendered figures and selectable objects at all three stages. |
| Hazard and recovery | Match starting pose and seed with and without a visible fire. Compare the first fear response, actual exposure, persistent injury, and the transition to rest after the fire subsides. |

## First animal models

Use the proportions and materials of the existing stylized Norse kit. At overview zoom, make species readable by body shape and stance. At inspection zoom, use the same validated dimensions for rig scale, ground placement and the simulation's body clearance. Keep the horse and dog recognizable in neutral colors on both bright and shadowed terrain.

Drive the visible walk and trot from observed movement and battle time so that animation stays in step with pause, terrain speed and acceleration. Inspect a level lane, a slope and a stationary recovery pose at both camera scales. Use a last-seen marker when the animal leaves sight and keep the active figure available only at the observed pose. Verify that battle restart removes the previous models and shadow casters.

## Implementation order and verification

The playable slice uses `m5-free-animals-v1`, inherited from the terrain, weather and fire behavior of `m3-fire-v1`. A scenario initializes neutral actors with optional authored roaming waypoints and walk or trot preference. The player controls human observers. The first drill places the horse and dog on separate routes so their clearance, visible motion and last-seen records are easy to compare.

The contract separates scenario initialization, faction contacts and diagnostic final state. A contact includes observed activity, gait, motion and shared body dimensions. Condition and behavior internals stay in the session and diagnostic replay. Existing rulesets keep their observation and replay shapes. A zero-animal run exercises compatibility with the inherited infantry simulation.

Implementation responsibilities are the ruleset and validation boundary, the fixed-tick animal simulation and shared movement queries, and the observation-driven browser drill. Test level movement, mixed occupancy, cover, fire and clock invariance before qualifying the browser view. The first drill consumes the existing command and camera controls.

1. Specify the ruleset, identity, profiles, observation policy and population limits in the schema and battle protocol. Generate interfaces and test cross-collection duplicates and rejection of animal group membership. Compare a scenario with zero animals against its inherited infantry setup, and replay archived earlier rulesets.
2. Implement species condition, movement and hazard response. Test profile validation, depth and clearance boundaries, mixed-body occupancy, injury and fear transitions, and concealed hazards. Develop sight projection and rendering against the schema in parallel.
3. Integrate the drill in the session and Worker. Test loss of sight, frozen memory and reacquisition, removal from rendering, shadow and picking collections, and independent victory and targeting rules for human combatants. Compare exact replays including hidden animal state and public observations at equal ticks across pause, 1×, 2× and 4×. Measure routing, sight, observation and frame costs, and verify teardown and restart.

S25 covers riding and mounted combat, S26 covers [carts and carriages](draft-transport.md), and S27 covers handler commands and dog combat. Mounted depth limits, boats and ferries, later species, and sensing overlays are tracked separately. [Milestone backlog](../../tasks/todo.md).

## S25 mounted approach

Coppergate finds include riding fittings. Oslo's Historical Museum documents horses as transport and describes the growth of a distinct equestrian elite in the Middle Ages. The drill uses one Norse-inspired rider to exercise a gameplay mechanic. Its equipment and outcomes are provisional, and the game leaves broader mounted roster roles to later scenario design. [York Archaeological Trust Coppergate report](https://www.collections.yorkarchaeologicaltrust.co.uk/files/original/129324/GB2837-PUB-INT-10-2.pdf#page=23) · [Historical Museum exhibition](https://www.historiskmuseum.no/english/exhibitions/exhibitions-archive/horsepower/ancient-horses-in-myth-cult-and-war/index.html).

An eligible warrior can board a visible, calm horse within 2.4 m if the access sweep is clear. Mounting takes 24 ticks. Dismounting takes at least 18 ticks and waits for the horse to slow. It checks side and rear landings against terrain, static obstacles and other actors. Loss of either participant or horse panic breaks the association at the first clear landing. If all landing paths are blocked, the pair keeps one movement authority while the search repeats. Each combatant retains its own wounds and identity. The group owns the individual rider throughout regrouping.

Walk and trot build on the free-horse profile. Canter starts from a provisional unloaded ceiling of 5.2 m/s. Rider and tack contribute 74 kg before equipment and ammunition. Load, stamina, injury, surface and turning reduce usable speed. The horse brakes before route waypoints and uses its swept clearance as the final barrier check. Ridden wading retains the infantry depth ceiling until L01. A mounted melee strike can begin winding up during an approach, then checks actual contact against ground, cover, horses, shields and warriors in order. A forward canter can increase the severity of a valid contact. Horse and rider take separate hits from melee and projectile flight.

The open and barricaded lanes use the same seed, rider, horse and opponent. The barricade blocks the direct approach, with room to ride around either end. The foot opponent anchors the far end of both lanes. The browser uses the observed gait and association to show tack and a seated rider. [Battle protocol](../architecture/battle-protocol.md#mounted-combat).

## S27 war dog drill

Dogs from Scandinavian and Finnish Late Iron Age burials document roles that include hunting and companionship. The trial uses the existing medium-sized dog rig in a hypothetical battlefield role. The attack and handling parameters are provisional gameplay values. [Prästgården study](https://doi.org/10.1017/eaa.2023.40) · [Luistari study](https://doi.org/10.1002/oa.3419).

The scenario assigns one trained dog per eligible handler. Follow tracks the handler's movement, Hold stays at the dog's current location, Release pursues opponents the dog personally detects, and Recall disengages and returns to follow. All movement uses the animal body's existing terrain, clearance and swept collision rules. Fear, injury and fatigue can interrupt the dog's attack. Losing the handler ends aggression while the dog remains individually simulated.

The open and screened trials have the same dog, handler, opponent and seed. The screen blocks the dog's direct sight to the opponent. In the open trial the dog can close to attack, and the player's Recall can interrupt the pending contact. The game resolves a landed bite through its shared injury model. Human melee and projectiles use a separate dog-sized body volume. The browser uses observed activity to pose the dog during an attack. [Battle protocol](../architecture/battle-protocol.md#war-dogs).
