# Free animals in the skirmish simulation

This is the proposed S24 design. Work starts after the M4 sandbox gate. The first exercise places a free horse and dog in a controlled arena with terrain, cover and fire. It demonstrates independent movement, personal perception, fatigue, fear, persistent injury and recovery of composure. Use the provisional size and gait values below to start calibration. Historical working roles and loaded movement belong to the later riding, transport and handling trials.

## Scale and gait references for the free-animal drill

Start the horse model at 1.32 m at the withers. Rúnar Leifsson reports estimates of about 1.24–1.43 m for 19 measured horses from Viking Age Icelandic burials. Oslo's Historical Museum gives a comparable size for the horses in Norwegian ship burials. These are archaeological samples selected by burial practice. [Leifsson, Icelandic burial study](https://opinvisindi.is/items/05ab2ab9-83f9-45ef-baa7-94dee3910f97/full) · [Historical Museum, horse finds](https://www.historiskmuseum.no/english/exhibitions/exhibitions-archive/horsepower/ancient-horses-in-myth-cult-and-war/index.html).

Start the dog model at 0.55 m at the withers, with a medium-large silhouette. Leifsson describes one Icelandic dog estimated at 0.53 m. Christopher Nichols places two Swedish Viking Age dogs from Prästgården in the 0.60–0.69 m range and documents wider size variation at other sites. Keep size and build as profile values so future scenarios can represent that variation. [Leifsson, Icelandic dog measurement](https://opinvisindi.is/server/api/core/bitstreams/0b71b785-9532-4ef8-b7d9-d8282260c62b/content#page=189) · [Nichols, Prästgården dogs](https://doi.org/10.1017/eaa.2023.40).

Use modern gait measurements as calibration for the first unloaded walk and trot. A Warmblood treadmill study covered 1.1–2.1 m/s walking and 2.5–5.8 m/s trotting. Carr and colleagues used 0.9–1.2 m/s walking and 1.8–2.6 m/s trotting for Border Collies and Labrador Retrievers. Start the level-ground drill at 1.5 and 3.0 m/s for the horse and 1.05 and 2.1 m/s for the dog. These four simulation values are provisional. [Equine gait study](https://pubmed.ncbi.nlm.nih.gov/21059056/) · [Canine gait study](https://doi.org/10.1371/journal.pone.0145396).

Qualify each gait on dry, level ground over ten simulated seconds. The path length and stance changes should agree at the same tick at 1× and 4×. Use the same dimensions for visual rig placement and simulation clearance checks. Add the separate slope, wet ground and fatigue trials from the verification sequence below.

## Authority and observation

Introduce an animal initialization collection and a faction animal-contact collection through the versioned battle schema. A new ruleset enables the collections and inherits the current environment. Existing rulesets retain their original scenario and observation shapes and replay behavior. Each animal has a battle-wide unique entity ID, a validated species reference and separate authoritative pose and condition. Initialization, runtime state and projected contacts have distinct schemas.

The provisional policy is that unhandled animals contribute no sight to either faction. They use personal sight to choose their own actions. A faction publishes a contact only after its warriors see that animal. The contact carries species, observed pose, readable activity and observation tick. Loss of sight freezes that record until reacquisition or restart. The renderer uses current contacts for models and dated memory for last-seen markers.

Free animals are outside infantry groups, leadership, combat acquisition and victory accounting. The drill uses fire exposure as its initial source of injury. Decide whether animals are passive targets for existing melee and projectile geometry before expanding the drill to combat. Later mounting, handling and harnessing use explicit associations that reference the same identities. An active attachment gives each participant one movement authority and preserves its own condition. Future acoustic contacts may describe an uncertain sound without exposing a visual identity or exact pose.

Pin the species profile data to the ruleset that enables animal initialization. A recorded scenario references the profile ID and the existing ruleset field. Each profile supplies its own validated dimensions and condition parameters. Replaying a scenario must use that ruleset's profile values even after rendering assets or later rulesets change.

## Physical behavior

- Give each species its own body clearance, gait and exertion limits, traversal profile, eye and target sample heights, and facing limits. Parameterize the existing movement and sight queries where they assume human geometry.
- Use one occupancy and accepted-sweep policy for mixed bodies. Reuse shared terrain traversal and bounded routing. Cache by layout and profile where reusable. Preserve infantry execution order for existing rulesets.
- Advance condition and behavior on authoritative ticks. Charge exertion once for accepted movement and apply new injury once. Update fear from perceived hazards, felt exposure and injury. Let the updated fear change subsequent movement. Use species condition and activity transitions for falls and incapacity.
- Start the drill with bounded deterministic roaming, hazard avoidance, flight and rest. Set a provisional ceiling of 200 combined actors for mixed fixtures and measure 24-, 80- and 200-actor workloads before setting a larger budget.

## First acceptance fixtures

| Fixture | Expected evidence |
| --- | --- |
| Dry level lanes | Each species walks and trots from rest. Compare distance, acceleration and end state at equal ticks. |
| Constrained crossing | Try the same gap and approach with the horse, dog and an infantry warrior. Choose the gap width from the validated body clearances and check that all accepted movement has enough space. |
| Occluded animal | Move a visible animal behind cover and back into view. Check that the faction's last-seen tick and pose freeze while the authoritative animal continues moving. Compare rendered figures and selectable objects at all three stages. |
| Hazard and recovery | Match starting pose and seed with and without a visible fire. Compare the first fear response, actual exposure, persistent injury, and the transition to rest after the fire subsides. |

## Implementation order and verification

1. Specify the ruleset, identity, profiles, observation policy and population limits in the schema and battle protocol. Generate interfaces and test cross-collection duplicates, rejection of animal group membership and earlier ruleset compatibility.
2. Implement species condition, movement and hazard response. Test profile validation, depth and clearance boundaries, mixed-body occupancy, injury and fear transitions, and concealed hazards. Develop sight projection and rendering against the schema in parallel.
3. Integrate the drill in the session and Worker. Test loss of sight, frozen memory and reacquisition, and removal from rendering, shadow and picking collections. Compare exact replays and publication at equal ticks across pause, 1×, 2× and 4×. Measure routing, sight, observation and frame costs, and verify teardown and restart.

S25 covers riding and mounted combat, S26 covers carts and carriages, and S27 covers handler commands and dog combat. Mounted depth limits, boats and ferries, later species, and sensing overlays are tracked separately. [Milestone backlog](../../tasks/todo.md).
