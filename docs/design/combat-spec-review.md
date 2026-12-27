# Early medieval combat specification review

This review covers `realistic_early_medieval_skirmish_combat_specification.md`, supplied by the owner on 2026-12-27. It compares the proposal with the first Shieldwall sandbox. The candidate changes below need prioritization before implementation. [Feature register](../../tasks/features.md) · [Backlog](../../tasks/todo.md).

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

## Leave out of the first implementation

- **Uncalibrated historical constants.** The document's reach bands, armor percentages, vision limits, shock times, fatigue multipliers and command ranges are starting hypotheses. Validate them by item, era, faction and test case. The sandbox models a representative spear with a 2.2 m length and a 1.65 m reach. A new effective reach band needs the same contact and stance conventions before it replaces that value. [Existing equipment measurements](../../packages/simulation/src/equipmentMeasurements.json).
- **Guaranteed outcomes from a role or situation.** Skip automatic downhill damage, an automatic break from a leader's fall, categorical mass advantages, unconditional guard bypass and perfect rear protection from a formation label. Distinguish how an actor detects a threat from how their equipment can physically intercept a contact.
- **Mandatory fight and decision sequences.** Skip timer-driven exchanges and universal pauses, synchronized relief or a single linear state machine for all warriors. The suggested priority order can guide candidate scoring. Keep the authoritative fixed-tick phases, including resolution of simultaneous contacts before the resulting wounds are applied. Preserve repeatable results when pause or speed changes the wall-clock schedule.
- **Blanket historical claims.** Treat period-wide claims about weapon prevalence, armor performance and formation doctrine as research questions. Use sources and uncertainty ranges specific to the equipment and encounter being authored.

These are follow-on infantry candidates. M5 still starts with S24 and its independently behaving animals. S25 can draw on the follow-on work on actual contact, acceleration and bracing when mounted movement and combat are introduced. [Animals proposal](animals.md) · [Milestones](../../tasks/todo.md).
