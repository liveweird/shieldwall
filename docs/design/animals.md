# Free animals in the skirmish simulation

This is the proposed S24 design. Work starts after the M4 sandbox gate. The first exercise places a free horse and dog in a controlled arena with terrain, cover and fire. It demonstrates independent movement, personal perception, fatigue, fear, persistent injury and recovery of composure. Historical roles and species measurements need their own evidence before profile values ship.

## Authority and observation

Introduce an animal initialization collection and a faction animal-contact collection through the versioned battle schema. A new ruleset enables the collections and inherits the current environment. Existing rulesets retain their original scenario and observation shapes and replay behavior. Each animal has a battle-wide unique entity ID, a validated species reference and separate authoritative pose and condition. Initialization, runtime state and projected contacts have distinct schemas.

The provisional policy is that unhandled animals contribute no sight to either faction. They use personal sight to choose their own actions. A faction publishes a contact only after its warriors see that animal. The contact carries species, observed pose, readable activity and observation tick. Loss of sight freezes that record until reacquisition or restart. The renderer uses current contacts for models and dated memory for last-seen markers.

Free animals are outside infantry groups, leadership, combat acquisition and victory accounting. The drill uses fire exposure as its initial source of injury. Decide whether animals are passive targets for existing melee and projectile geometry before expanding the drill to combat. Later mounting, handling and harnessing use explicit associations that reference the same identities. An active attachment gives each participant one movement authority and preserves its own condition. Future acoustic contacts may describe an uncertain sound without exposing a visual identity or exact pose.

## Physical behavior

- Give each species its own body clearance, gait and exertion limits, traversal profile, eye and target sample heights, and facing limits. Parameterize the existing movement and sight queries where they assume human geometry.
- Use one occupancy and accepted-sweep policy for mixed bodies. Reuse shared terrain traversal and bounded routing. Cache by layout and profile where reusable. Preserve infantry execution order for existing rulesets.
- Advance condition and behavior on authoritative ticks. Charge exertion once for accepted movement and apply new injury once. Update fear from perceived hazards, felt exposure and injury. Let the updated fear change subsequent movement. Use species condition and activity transitions for falls and incapacity.
- Start the drill with bounded deterministic roaming, hazard avoidance, flight and rest. Set a provisional ceiling of 200 combined actors for mixed fixtures and measure 24-, 80- and 200-actor workloads before setting a larger budget.

## Implementation order and verification

1. Specify the ruleset, identity, profiles, observation policy and population limits in the schema and battle protocol. Generate interfaces and test cross-collection duplicates, rejection of animal group membership and earlier ruleset compatibility.
2. Implement species condition, movement and hazard response. Test profile validation, depth and clearance boundaries, mixed-body occupancy, injury and fear transitions, and concealed hazards. Develop sight projection and rendering against the schema in parallel.
3. Integrate the drill in the session and Worker. Test loss of sight, frozen memory and reacquisition, and removal from rendering, shadow and picking collections. Compare exact replays and publication at equal ticks across pause, 1×, 2× and 4×. Measure routing, sight, observation and frame costs, and verify teardown and restart.

S25 covers riding and mounted combat, S26 covers carts and carriages, and S27 covers handler commands and dog combat. Mounted depth limits, boats and ferries, later species, and sensing overlays are tracked separately. [Milestone backlog](../../tasks/todo.md).
