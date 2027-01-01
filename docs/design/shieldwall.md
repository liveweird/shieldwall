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

### Reorientation

Form formation builds slots at the requested bearing and assigns warriors to them. Reorient formation changes the bearing by turning the warriors around their actual center. Each warrior retains their relative place, including the spacing around gaps and partly filled ranks. Each tick checks the turn against terrain, obstacles and the other warriors. If there is insufficient room, the whole formation holds its last safe pose and reports blockage. The formation stance and standing engagement setting carry through the turn. [Turning Yard checkpoint](../development/l15-turning-yard-checkpoint.md).

### Rank depth and the infantry wedge

The formation controls let players trade frontage for depth by setting the number of rows. A single row gives a broad line, one warrior per rank gives a column, and intermediate depths divide the group across several ranks. The shieldwall remains a close-order stance. The account of Maldon supports the presence of a shieldwall, with exact spacing and rank depth still open to interpretation. [The Battle of Maldon](https://oldenglishpoetry.camden.rutgers.edu/battle-of-maldon/)

The game’s wedge places a narrow front ahead of progressively broader ranks. Saxo Grammaticus describes rows of two, three, four and so on in one legendary account and gives a different pattern elsewhere. He wrote around 1200, and the surviving Old Norse evidence for the *svínfylking* also comes from later texts. A sixth-century account by Agathias describes a pointed Frankish–Alemannic array at Casilinum. That account gives a closer Frankish comparison, with a different scale and its own literary conventions. Together these sources support a plausible shape for play and leave its exact use and dimensions uncertain. [Saxo, Book VII](https://hrafn-wikinger.com/en/sources/gesta-danorum/book-vii/) · [Saxo, Book I](https://original.sacred-texts.com/neu/saxo/saxo01.htm) · [Philip Rance, pp. 75–77](https://real.mtak.hu/24952/1/Romania_Gothica_u.pdf#page=76)

The filled, centered ranks and adaptation to group size are provisional. The wedge uses normal infantry spacing and individual combat rules. Facing, equipment, reach, occupied space and morale determine what happens when the formation moves or meets opposition. [Formation orders checkpoint](../development/m1-formation-orders-checkpoint.md#row-count-and-wedge)

## Physical coverage

Each able shield bearer facing within 15° of its preferred shieldwall bearing may brace while holding, engaging, settled, or withdrawing in a rigid formation. The simulation derives the observable `shieldBraced` field from the current state. Forming, passage and ordinary travel release the brace.

A braced shield disc sits about 0.42 m forward, 0.17 m to the shield side and 1.16 m above the ground relative to its owner. Effective radius depends on the warrior's shield control and is capped at the physical radius of the equipment. The authoritative strike probes test the actual discs and body zones of every intersected warrior, then resolve the nearest contact. The compact spacing allows a neighbouring shield to intercept a path toward another warrior. Exposed flanks and empty spaces remain governed by the same geometry. Braced warriors do not independently turn to acquire targets beyond the weapon strike arc.

The optional Shield Grip drill requires a wounded shield arm to meet the existing 40% shield-control threshold before the warrior can brace. Below it, the warrior keeps the same equipped shield in the free-held position. Its existing physical disc can still intercept a centered strike. Brace state updates in battle time and drives the observed guard pose. [Matched Shield Grip drill](../development/l19-wound-marks-checkpoint.md#shield-grip-drill).

The dimensions and guard geometry build on the [equipment and condition design](equipment-and-condition.md) and [initial melee design](melee.md). The historic artefact research supports representative round shields and active shield handling. The spacing, fixed guarding pose, angular tolerance and withdrawal speed factor are provisional gameplay choices. The team will calibrate them against frontal, flanking and larger-warband outcomes.

The original stylized warrior assets use a 0.9 m round shield and separate guard, guarded march and guarded strike poses. The renderer selects the pose from the observed brace state and simulation tick, with close and group-focus camera controls for inspection. The animation approximates the analytical shield pose and retains the existing compact strike animation model.

## Casualties and regrouping

Incapacitated warriors remain at their position as collision obstacles. A casualty changes the group's membership revision. The original shieldwall drill puts the survivors on hold. Skirmish groups and groups with an explicit combat formation policy can continue an existing Engage order. Their preferred formation bearing and stance are retained, and offsets are rebuilt from their actual positions. The gap persists until warriors move from those positions. A fallen warrior may obstruct the attempted reformation. Split and merge continue to rebuild groups at actual positions while clearing formation shape preference. Individual wounds, stamina and recovery persist.

## Formation under pressure

Treat the ordered formation as a set of goals for the individual warriors. A wounded warrior may lag, hold a different angle or protect less space as their movement or shield control declines. Slopes, trees, fences and buildings can force uneven spacing, a bent line or a temporary column. A missing warrior leaves actual space in the line. Measure coverage from the shields, bodies and facing at their current elevations. A group can regain cohesion when its members have enough room and time to move into an effective position.

In S23, compare an intact line with a line containing a mobile wounded fighter and a gap where another warrior went down or left. Use a slope and a nearby obstacle to test coverage and reformation. Check at overview and close zoom that the visible ranks and the actual paths of incoming attacks agree. [Terrain tactics](terrain.md#tactical-ground-and-cover).

## Local fighting after contact

The Old English poem about Maldon describes both a shieldwall and individual actions within the battle. The poem and surviving equipment provide limited evidence for exact spacing, movement or how often formations broke up. Treat these as gameplay calibration questions. [The Battle of Maldon](https://oldenglishpoetry.camden.rutgers.edu/battle-of-maldon/) · [Early Anglo-Saxon shield archaeology](https://www.cambridge.org/core/journals/archaeologia/article/abs/iv-the-use-of-the-shield-combat-and-display/64DCD056A26D4ED9C61E4D390F9BE4D7).

The Formation Contact trial lets warriors using Engage nearby make short adjustments around their assigned places. Individual sight attracts steps toward reachable opponents and spacing keeps bodies apart. A stepping shield bearer releases the brace until their next settled pose. Hold fixes the current positions, and Move, withdrawal and rout use the normal movement authority.

A pressured, tired or wounded front warrior can give their place to a fresh reserve. Both use a collision-checked path around their file, and the exposed opening remains real until the reserve reaches it. The exchange preserves the actual places reached if a new order, incapacity, rout or a blocked path interrupts it. [Formation Contact checkpoint](../development/l13a-formation-contact-checkpoint.md)

### Combat formation preference

Choose **Preserve formation** to have the warriors fight from their positions during **Engage nearby**. Choose **Engage at will** to let individual warriors step out of their ranks to reach nearby opponents they perceive. The local approach uses checked movement and the warrior's current pace. It can expose gaps, and shield coverage follows the actual position and facing of each warrior. A warrior’s weapon, reach and available space still determine their attacks.

Hold stops this movement. Travel, withdrawal and morale-driven actions retain their authority. Switching back to Preserve holds the positions reached so far. Issue **Form formation** to assemble the group again through checked movement. The preference is separate from the formation shape and from the attack initiative stance. The first implementation covers directly controlled ground infantry.

### Automatic self-defense

The Engagement Stances trial adds a group setting independent of shieldwall formation and movement orders. A held shield intercepts strikes through its physical coverage in every setting.

| Stance | Behavior |
| --- | --- |
| Attack on sight | Initiate against a personally detected threat when the current order and suitable equipment permit it. Keep Hold positions fixed. |
| Attack when engaged | Defend against a perceived immediate attack or direct threat. React during a visible commitment when there is time. This is the provisional default. |
| Remain passive | Follow orders without initiating attacks or retaliating autonomously. Physical shield interception still applies. An explicit attack order allows attacks for that order. |

The trial uses personal sight, equipment, reach and morale. A warrior may counter a visible wind-up in range or finish a response already committed. Hold fixes the group's positions, and withdrawal keeps control of movement and facing. When regrouping, a split inherits the original stance. A merge keeps the retained group's stance. L13c will qualify rear and flank reactions, including nearby allies covering different directions. [Engagement Stances checkpoint](../development/l13b-engagement-stance-checkpoint.md)

## Verification strategy

Use matched geometry probes for frontal protection, neighbouring interception, flanking, gaps and braced targeting. Exercise the normal worker commands with actual Rapier movement, including reformation, slow facing-preserving withdrawal through a constrained passage, friendly traffic coordination, cancellation and casualty gaps. Reproduce earlier traces and compare the new ruleset at equal battle ticks across rates.
