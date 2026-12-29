# Early medieval combat specification review

This review covers `realistic_early_medieval_skirmish_combat_specification.md`, supplied by the owner on 2026-12-27. It compares the proposal with the first Shieldwall sandbox. The candidate register below preserves the design ideas in this repository. Exclusions require an explicit decision. The exclusion list is currently empty. [Feature register](../../tasks/features.md) · [Backlog](../../tasks/todo.md).

The specification fits the project's direction on terrain, spacing, equipment, physical condition and self-preservation. Shieldwall's first release already demonstrates those interactions at the level of individual warriors and mutable groups. The strongest extension is weapon-specific melee geometry, because it gives the existing terrain, shieldwall and formation systems more consequences without adding a separate combat system.

## Coverage and gaps

| Specification | Shieldwall already has | Gap or decision |
| --- | --- | --- |
| Weapon reach, clearance and timing (§1) | Measured equipment, facing and reach, timed attacks and recovery, and 3D contact with terrain, shields, nearby bodies and obstacles. | Minimum useful reach and weapon-family-specific paths and space requirements. The current profiles use simplified contact probes. |
| Equipment loss and replacement (§2) | Persistent equipment profiles and timed bow/sidearm switching. | General equipment ownership, voluntary drops, disarms, shield condition and world pickup. A single fallback to a carried sidearm can be tested before adding ground equipment. |
| Armor and wounds (§3) | Localized injuries, bleeding, trauma, arm impairment, reduced movement from leg wounds, incapacitation and separate morale. | Authored armor coverage, layers and response to contact type. Resolve and verify how the layer changes the existing wound outcome before adding more condition states. |
| Shields, cohesion and combat flow (§§4–5) | Directional physical shield coverage, neighbour interception, bracing, withdrawal, actual gaps, fallen bodies, fatigue, leadership, retreat and rout. | Active shield actions, durability, weapon-specific crowding, conditional relief of tired ranks and infantry momentum/knockdown. Value these individually through tests. |
| Mass, inertia and environment (§§6–7) | Gear mass affects fatigue and mobility. Elevation, obstacles, wet surfaces, water and weather affect movement, vision and shooting. | Weapon handling differences beyond mass, load distribution, equipment-specific heat burden and dynamic ground wear. Existing weather and load rules provide a base for calibration. |
| Awareness, position and surprise (§§7–8) | Directional, terrain-tested sight, faction memory, observed events, physical firing lanes and a shared observation boundary for player and CPU. Elevation already changes actual sight, contact and traversal. | Tactical hearing, helmet-specific sensory effects, local readiness/reaction delay, body-scale variation and detailed footing failure. Combat audio is presentation. Tactical hearing belongs to L05. |
| Missiles and crowd effects (§7) | Finite arrows, timed preparation, physical cover and friendly arrow hits. The CPU screens known friendly firing lanes. Melee treats friendly bodies as obstructions. Fallen warriors can obstruct contact and movement. | Other missile families, spent ammunition recovery, embedded missiles, crowd-induced strike changes and actual stumbling states. |
| Formations, leadership and command (§9) | Mutable groups, controlled width and facing, column compression and reformation, shieldwalls, local individual and group behaviour, and physical leaders. | Further formation shapes, deliberate rank relief, feigned retreat and more explicit tactical coordination. Voice, signals and couriers belong to the optional commander design in L06. |

Implementation references. [Equipment and condition](equipment-and-condition.md) · [Melee](melee.md#contact-geometry) · [Ranged](ranged.md) · [Shieldwall](shieldwall.md#physical-coverage) · [Leadership](leadership-morale.md) · [Terrain](terrain.md#tactical-ground-and-cover) · [Perception](perception.md#terrain-and-acoustics) · [CPU](ai.md#state-perception-and-orders).

## Best candidates to apply

1. **Weapon-specific space and timing.** Give the existing spear, axe and sword profiles distinct practical reach bands, contact paths and commitment/recovery. Let the same authoritative geometry explain the outcome in open ground, a crowded rank and by an obstacle. Make the CPU's decision and player feedback reflect that distinction. Keep measurements separate from provisional gameplay calibration.
2. **Armor coverage through the wound pipeline.** Use a small set of historically sourced armor profiles with body-region coverage, contact categories and bounded effects. Extend the existing injury and condition model, then compare identical controlled contacts against each profile. Add roster weight and endurance effects through the existing load model when they are measurable.
3. **Local readiness and formation relief.** Use current guard, fatigue, observation and occupancy as inputs to a small readiness or relief extension. A replacement needs room and time to move. Preserve player command and actual gaps. Test a rotation or withdrawal drill before automatic rotation or a feigned retreat preset.

The first candidate is useful as a 12 versus 12 matched drill with a narrow approach, an open control and a wounded or missing defender. Test clear versus obstructed attacks, shield and body coverage, understandable order feedback and equality at the same tick at 1× and 4×. Then check work and frame budgets at 100 versus 100. Version new rule fields or observable state when they cross the battle contract. [Battle protocol](../architecture/battle-protocol.md) · [Qualification](../development/m4-sandbox-preview.md).

## Adapt or defer

- Treat the proposal's 5–30-person battles as valuable drills. Keep Shieldwall's 100-per-side ceiling and use smaller cases to isolate mechanics.
- Let approach, footing, elevations and contact geometry determine the advantages of high ground and flanks. Keep threat detection, guard geometry and reaction timing separate. Their interaction also makes ambushes possible without an automatic stun or guaranteed break.
- Keep signal delays, tactical hearing and leadership responsibilities scenario- and faction-specific within L05 and L06. Retain the sandbox's immediate group order controls. Treat shape names such as wedges and rings as candidate orders whose benefits must come from actual positions and coverage.
- Defer general scavenging, detailed weapon entanglement, grappling, continuously deforming terrain, equipment heat simulation and fine-grained anthropometrics. Each needs its own gameplay case, animation support and performance evidence. Ground equipment also needs stable identity, ownership, replay and observation rules.

## Cautions before adoption

- **Uncalibrated historical constants.** The document's reach bands, armor percentages, vision limits, shock times, fatigue multipliers and command ranges are starting hypotheses. Validate them by item, era, faction and test case. The sandbox models a representative spear with a 2.2 m length and a 1.65 m reach. A new effective reach band needs the same contact and stance conventions before it replaces that value. [Existing equipment measurements](../../packages/simulation/src/equipmentMeasurements.json).
- **Guaranteed outcomes from a role or situation.** Skip automatic downhill damage, an automatic break from a leader's fall, categorical mass advantages, unconditional guard bypass and perfect rear protection from a formation label. Distinguish how an actor detects a threat from how their equipment can physically intercept a contact.
- **Mandatory fight and decision sequences.** Skip timer-driven exchanges and universal pauses, synchronized relief or a single linear state machine for all warriors. The suggested priority order can guide candidate scoring. Keep the authoritative fixed-tick phases, including resolution of simultaneous contacts before the resulting wounds are applied. Preserve repeatable results when pause or speed changes the wall-clock schedule.
- **Blanket historical claims.** Treat period-wide claims about weapon prevalence, armor performance and formation doctrine as research questions. Use sources and uncertainty ranges specific to the equipment and encounter being authored.

These are follow-on infantry candidates. M5 still starts with S24 and its independently behaving animals. S25 can draw on the follow-on work on actual contact, acceleration and bracing when mounted movement and combat are introduced. [Animals proposal](animals.md) · [Milestones](../../tasks/todo.md).

## Candidate register

The register follows the original proposal's subjects. It preserves mechanics, content options and calibration questions. The backlog links here for detail.

### Weapons and attack space (§1)

- Record physical dimensions, practical minimum and maximum reach, attack path, needed clearance, attack phases and recovery by weapon and stance. Use obstruction by allies and terrain to distinguish clear, deflected, weakened and aborted contacts. Retain the option for a shorter handling mode or a carried alternative when a weapon has limited room.
- Consider separate thrust, overhead and lateral attack profiles, combined cutting, piercing and impact effects, edge or contact alignment, leverage, handling and stiffness during contact. Preserve the differences between committing to an attack, recovering, changing direction and contesting a contact.
- Keep short blades, one-handed spears, swords, one-handed axes, two-handed axes, maces, javelins and throwing axes as roster candidates by place and period. Compare shield compatibility, space needs, handling and mixed contact effects. Treat the proposal's reach and range bands as calibration questions.

### Equipment loss, switching and ground objects (§2)

- Consider losing or dropping equipped gear through injury, loss of control, breakage, entanglement or a deliberate emergency action. Preserve gear condition and ownership when it becomes a world object.
- Generalize timed switching between primary equipment and a sidearm. Track the temporary cost to readiness, the option to drop instead of stow during an exchange and the character's decision to keep using compromised equipment.
- Consider picking up weapons, shields and spent missiles from the battlefield. Preserve fit, equipment familiarity, current condition and encumbrance. Model the time and exposure of a pickup and let actors consider threat, cover and allied support before committing.
- Qualify weapon loss and dropped-object ownership in L13h before field pickup in L13i. L13j tests an authored dagger or knife for one suitable archer roster through the existing bow-to-sidearm switch. Keep that roster trial independent of field pickup.

### Armor, shield actions and injuries (§§3–4)

- Keep unarmored, textile, mail, combinations of layers and helmet coverage as sourced profile candidates. Resolve deflection or guard before the covered body contact. Consider different layer responses to cut, pierce and impact, including transmitted shock, with penetration and absorption treated as calibration questions.
- Extend local injuries through persistent impairment, pain, stagger, fracture, bleeding, incapacitation and grip loss where an observable distinction is useful. Preserve independence between physical condition and willingness to fight.
- Consider active guard movement and shield control actions, including bracing, deflection, pushing, bashing and brief interference with another weapon. Preserve shield integrity, breakage and the effect of embedded projectiles on shield handling as separate candidates.
- In an L13 duel, test a shield covering a wider sector on its side and a narrower, timed weapon parry. Require awareness and actual interception for either. Reach, hand position, readiness and crowding govern the result. Reconstruction trials inform plausible shield movement. Relative effectiveness and timing remain provisional. [Viking Age round shield research](https://combatarchaeology.org/round-shields-and-martial-practices-of-the-viking-age/).
- Use actual neighbouring shield coverage, facing, spacing and missing warriors to express mutual protection. Compare the consequences of crowding for different weapon paths and room to reform.

### Combat flow, load and inertia (§§5–6)

- Compare acceleration, commitment, contact and bracing in charges. Keep potential stagger, knockdown, morale shock and risk for overcommitting as conditional effects. Keep bounded close-contact grappling as a later prototype candidate.
- Separate the mounted canter contact bonus from the proposed foot charge. Test approach speed and commitment, movement and attack stamina, effective load and defender bracing separately. Additional load can cost acceleration and stopping room. Only actual valid contact can affect the defender.
- Preserve exertion, fatigue, guard deterioration, recovery and local pauses or disengagement. Consider experience and discipline, perceived threat and the state of nearby companions when actors decide to stay, withdraw or rout. Preserve the proposed clash, recovery and adrenaline timings as hypotheses to test.
- Evaluate evasive action as a planted step, turn or lean within available space. A strike misses when the body actually clears its path. Compare how carried mass and its distribution, footing, fatigue and leg wounds affect repeated movement and recovery. Later plate armor treadmill results support an exertion cost. They provide no mail-specific agility coefficient for the first roster. [Armored locomotion study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3248716/).
- Compare handling from mass distribution and balance. Consider attack commitment, redirection, recovery after a miss, weapon load at the grip and resistance to displacement during contact. Include body and carried mass in experiments on acceleration, braking and stability.
- Keep separate candidates for torso, head and limb load, equipment fit, thermal buildup and recovery, and load or ground pressure interacting with mud, snow and slopes. Calibrate those effects through the existing load, terrain and weather systems.

### Awareness, footing, missiles and cohesion (§7)

- Preserve equipment-dependent vision and hearing, local battle noise, uncertain sound contacts and signal reliability. Keep visual awareness, audibility and command delivery as distinct rules. Link the sensing work to L05 and the optional command model to L06.
- Consider slope-related effort and stability, dynamic ground wear from traffic, slipping, stumbling and balance loss during exertion or contact. Keep authored terrain and existing movement geometry as the controls for those experiments.
- Preserve temporary weapon binds, trapping and alternate handling modes as animation and state candidates. Preserve finite javelins, thrown axes, slings and their suppression effects, guard reactions, interference from embedded missiles and recoverable ammunition as separate extensions to existing bows.
- Consider melee friendly contact, falling bodies as hazards, crowd interference, follow-on morale effects near casualties and second-rank activity governed by clear space. Preserve cohesion, trust and veteran discipline as group qualities that can affect response and recovery.

### Position, physical variation and readiness (§8)

- Explore body and equipment scale, reach, occupied space, target silhouette, acceleration and stability together. Preserve trade-offs between size, mobility, contact and cover when adding anthropometric variation.
- Preserve facing, shield placement, flanking, rear exposure and geometry-limited access around narrow approaches. Compare elevation, line of sight, contact height, traction, momentum and braking with matched terrain controls.
- Consider footspeed, spacing control, attack and recovery tempo, and reaction latency influenced by condition, morale, equipment and experience. Keep unreadied equipment, delayed response to surprise, local morale shock and cohesion loss as testable ambush effects.

### Formations, tactics and command (§9)

- Retain line or shieldwall, wedge, loose screen and emergency ring as formation options. Include front and supporting rank roles, potential coverage overlap, turning room, spacing and movement trade-offs. Use 5–30-person drills to isolate these effects and keep the 100-per-side qualification target.
- Keep missile stand-offs, contact pressure, pauses, relief of tired or injured ranks, feigned retreat and exploitation of real gaps as candidate group behaviours. Allow deliberate execution through the current mutable group system and test when local automation adds value.
- Preserve leaders as physical participants with morale and cohesion effects, coordination of volley or movement decisions, and local consequences of injury or loss. Keep voice, limited horn signals, visible standards, physical runners and rally anchors as optional command experiments.
- Retain subgroup leadership, faction-specific titles, broad orders understood locally and fallback to standing orders or local judgement when isolated. Treat suggested subgroup sizes as a fixture layout and calibration question.

### Simulation principles and calibration (§10)

- Preserve differentiated physical outcomes, explicit geometry and equipment state, independent morale and injury, and individual local transitions. Consider how an already committed action resolves when a warrior incurs a severe fresh wound. Use the proposed awareness, placement, timing and mass questions as an explanation and utility-scoring checklist. Preserve the existing authoritative tick and simultaneous-contact contract.
- Keep the candidate phases of spacing, exchanging, committing, recovering, switching, disengaging, routing and incapacity as composable states. Preserve ideas for disarm, bind and scavenging transitions in their own systems.
- Maintain calibration questions around weapon reach and range, armor and coverage, inertia and load placement, endurance and recovery, equipment-related vision and sound, slope and traction effects, formation spacing, reaction delay and command range. Keep comparisons in matched scenarios with provenance and uncertainty. Existing supported values and release rulesets provide the controls.
