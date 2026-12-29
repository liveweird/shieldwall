# Initial melee contact and injuries

S12 adds the `m2-melee-v1` ruleset at 30 simulation ticks per second. It inherits the equipment catalogue, individual condition, Rapier-backed movement, formation orders and dynamic groups from earlier rulesets.

## Engagement and timing

`Engage nearby` is a standing order. A capable warrior with an eligible opposing contact in the forward acquisition arc may commit to an attack. Warriors hold their positions during this order. The initial duel uses a spear against a sword, each with a round shield. The scenario assigns the opposing warrior an engagement order. S13 adds [shieldwall stance and commanded withdrawal](shieldwall.md). Pursuit, threat and autonomous withdrawal decisions are S14–S15 work.

Each strike has a wind-up and recovery. Base timing is provisional and is adjusted by derived weapon control. An attack commits to a world-space aim point during wind-up. Its impact is tested against current geometry at the scheduled tick; movement, facing, equipment reach, other warriors and obstacles can affect the result. A new move, hold or formation order cancels committed strikes that have yet to resolve.

| Weapon | Base wind-up | Base recovery | Stamina expenditure | Initial wound type |
| --- | ---: | ---: | ---: | --- |
| Spear | 9 ticks | 15 ticks | 0.045 | Puncture |
| Sword | 7 ticks | 12 ticks | 0.040 | Cut |
| Axe | 11 ticks | 18 ticks | 0.060 | Cut |
| Belt knife | 5 ticks | 9 ticks | 0.027 | Puncture |

A warrior must have enough stamina to pay the weapon cost before committing to a strike. A ready warrior can rest until that condition is met. These durations, arcs, accuracy distributions and wound coefficients are provisional gameplay parameters. The historical research provides representative shield and weapon dimensions and evidence of active use, with substantial variation in construction and technique. See the [equipment catalogue evidence](equipment-and-condition.md), [Warming's experimental investigation of round shields](https://combatarchaeology.org/wp-content/uploads/2014/10/CA-article-Experimental-archaeology-1.pdf) and [the reassessment of the Gokstad shields](https://doi.org/10.1080/17416124.2023.2187199).

The separate [Clearance Trial](weapon-clearance.md) checks the space a sword or axe needs before its existing terminal contact.

### Timing within a formation

Warriors with the same weapon and similar readiness can become eligible together and begin a strike on the same tick. The renderer follows their observed phases, so this also synchronizes the visible swings. L17 proposes bounded, deterministic variation in when individual warriors commit and recover. Start with a standing-line trial so footwork does not hide the timing result. Preserve the authoritative impact tick as the contact point in the animation. Calibrate the variation against repetition and reaction time, retaining simultaneous strikes where timings naturally coincide.

## Contact geometry

The authoritative model uses metre-based 3D analytical contact geometry. A reach-limited segment extends from a representative weapon hand location toward the committed aim. Upright warriors have anatomical spheres for the head, torso, arms and legs, a finite frontal disc represents the shield, and static obstacles are height-aware cuboids. Acquisition checks whether a standing body zone is within the weapon hand’s physical reach. The nearest contact selects the impact outcome. Shield control reduces the effective interception radius, and weapon control affects aim dispersion, strike timing and severity. The initial profiles model a right-hand weapon and centre-grip round shield. Friendly contact obstructs the strike. Results include `hit`, `shield-block`, `miss` and `obstructed`.

Strike trajectories use simplified contact probes. Sword and axe swings check pre-delivery clearance. A spear or belt knife thrust checks the reach-limited terminal segment. Continuing refinement should distinguish blade sweeps, spear thrusts, guard positions, active parries, armour interactions and shield condition. A rendered animation is driven by observed simulation ticks. The existing stylized melee clip and temporary contact markers give feedback; the rendered weapon pose and analytical contact geometry require closer alignment in S13 and asset refinement.

## Condition lifecycle

Strikes expend stamina. A connected body strike appends a uniquely identified, localized wound. Cuts and punctures accumulate blood loss during advancing ticks. Severe head, torso or cumulative trauma and accumulated blood loss can lead to lasting incapacity. The injury thresholds and bleeding coefficients are gameplay calibrations and should be iterated against plausible duel and battlefield outcomes. Existing wounds persist when stamina recovers. No healing or respawn occurs within the fight. An incapacitated condition is retained at the moment of incapacity; further deterioration and mortality are future refinements.

Incapacitated warriors stop attacking and moving. They remain entities at their last position. Command groups remove affected members, and surviving groups hold with rebuilt geometry and a new revision. Empty groups cease to exist. Pending strikes are cancelled before acquiring new attacks from the revised group orders. The remaining members can receive new orders. The engine retains the conservative movement footprint of fallen warriors and a low contact sphere for strike obstruction until body and ground collision are refined.

Impact outcomes for a tick are computed before applying the resulting wounds, allowing simultaneous strikes. Random choices use seeded attack identity, sequence and tick. The authoritative simulation controls all transitions during pause and simulated time acceleration. The recent event stream is bounded for observations and is withheld by the hidden-contact policy. An all-visible training arena exposes nearby opponent animation phases and impact feedback. Exact condition and wound lists stay within the owning faction's observation.

## S16 combined combat

The ranged ruleset separates melee impact planning and acquisition from the shared damage lifecycle. Melee and already released arrows propose fresh impacts before wounds are applied. The common commit processes those wounds, incapacity and bleeding, then the session reconciles casualties and morale once. A stowed shield has its finite rear geometry and no frontal guard. Earlier melee rulesets retain their original ordering and wound identities through the compatible orchestration entry point. See the [ranged design](ranged.md).

The [Last Arrow drill](../development/l13j-last-arrow-checkpoint.md) compares a bowman authored with a belt knife and the standard sword-and-shield fallback. The last shot, recovery and switch use the existing ranged lifecycle. The two loadouts enter the same melee order and contact geometry with different reach and strike timing.
