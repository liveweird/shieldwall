# Shieldwall formation, protection and withdrawal

S13 introduces the `m2-shieldwall-v1` ruleset. It inherits the S12 melee state machine, equipment and persistent injuries, explicit formation orders, dynamic groups, adaptive movement and Rapier static collision.

## Orders and stance

A formation may specify the `shieldwall` stance. The existing formation planner assigns warriors to checked slots, with a provisional 0.75 m lateral pitch and the existing 1 m rank pitch. Ordinary formations retain a 1 m lateral pitch. The stance and world-space bearing are preferred formation data. The physical positions of the individual warriors determine coverage and collision.

| Order | Movement and combat behavior |
| --- | --- |
| Form formation | Synchronised checked slot changes, with the requested bearing on arrival. |
| Hold position | Stationary guard, with no attack commitment. |
| Engage nearby | Stationary weapon attacks within individual reach and arc. A braced warrior maintains the formation bearing. |
| Issue move | Existing condition-limited travel, adaptive compression and reformation. Guard is resumed when settled facing the formation bearing. |
| Withdraw facing held | Existing checked routes, half the individual condition-derived travel allowance, and the original facing during each step. Cancels attack intent. |

Withdrawal accepts a destination in the arena. The player supplies the retreat direction. Withdrawing away from opposing warriors preserves the front towards them. The formation can compress through constricted terrain using the existing planner. Guard is released during passage, synchronized reformation and traffic staging. A blocked withdrawal remains subject to occupancy checks and retry. A normal move uses travel-facing and loses bracing during travel. The standing `engage` order does not chase opponents. Pursuit and autonomous tactical decisions belong to later milestones.

## Physical coverage

Each able shield bearer facing within 15° of its preferred shieldwall bearing may brace while holding, engaging, settled, or withdrawing in a rigid formation. The simulation derives the observable `shieldBraced` field from the current state. Forming, passage and ordinary travel release the brace.

A braced shield disc sits about 0.42 m forward, 0.17 m to the shield side and 1.16 m above the ground relative to its owner. Effective radius depends on the warrior's shield control and is capped at the physical radius of the equipment. The authoritative strike probes test the actual discs and body zones of every intersected warrior, then resolve the nearest contact. The compact spacing allows a neighbouring shield to intercept a path toward another warrior. Exposed flanks and empty spaces remain governed by the same geometry. Braced warriors do not independently turn to acquire targets beyond the weapon strike arc.

The dimensions and guard geometry build on the [equipment and condition design](equipment-and-condition.md) and [initial melee design](melee.md). The historic artefact research supports representative round shields and active shield handling. The spacing, fixed guarding pose, angular tolerance and withdrawal speed factor are provisional gameplay choices. The team will calibrate them against frontal, flanking and larger-warband outcomes.

The original stylized warrior assets use a 0.9 m round shield and separate guard, guarded march and guarded strike poses. The renderer selects the pose from the observed brace state and simulation tick, with close and group-focus camera controls for inspection. The animation approximates the analytical shield pose and retains the existing compact strike animation model.

## Casualties and regrouping

Incapacitated warriors remain at their position as collision obstacles. A casualty interrupts the affected group's engagement, changes surviving membership revision, and puts the survivors on hold. Their preferred formation bearing and stance are retained, and offsets are rebuilt from their actual positions. The gap persists until a new explicit formation order moves them through checked space. A fallen warrior may obstruct the attempted reformation. Split and merge continue to rebuild groups at actual positions while clearing formation preference. Individual wounds, stamina and recovery persist.

## Formation under pressure

Treat the ordered formation as a set of goals for the individual warriors. A wounded warrior may lag, hold a different angle or protect less space as their movement or shield control declines. Slopes, trees, fences and buildings can force uneven spacing, a bent line or a temporary column. A missing warrior leaves actual space in the line. Measure coverage from the shields, bodies and facing at their current elevations. A group can regain cohesion when its members have enough room and time to move into an effective position.

In S23, compare an intact line with a line containing a mobile wounded fighter and a gap where another warrior went down or left. Use a slope and a nearby obstacle to test coverage and reformation. Check at overview and close zoom that the visible ranks and the actual paths of incoming attacks agree. [Terrain tactics](terrain.md#tactical-ground-and-cover).

## Verification strategy

Use matched geometry probes for frontal protection, neighbouring interception, flanking, gaps and braced targeting. Exercise the normal worker commands with actual Rapier movement, including reformation, slow facing-preserving withdrawal through a constrained passage, friendly traffic coordination, cancellation and casualty gaps. Reproduce earlier traces and compare the new ruleset at equal battle ticks across rates.
