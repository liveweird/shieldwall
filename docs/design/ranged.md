# Initial Norse ranged weapons

S16 adds bow-equipped characters and physically simulated arrows to the early medieval skirmish. The initial reference is a Norse-inspired self bow, with the same individual condition and historical equipment approach used for melee. The profile and provisional timing parameters belong to the simulation ruleset so a seeded battle remains reproducible.

## Historical evidence

The Viking Ship Museum describes a preserved yew bow from Haithabu (Hedeby), 1.915 m long, with an estimated draw force of about 45 kgf and a reported maximum range near 200 m. It also describes archaeological finds of iron arrowheads and pine and birch arrow shafts. These support the initial bow silhouette, material and broad ballistic scale. [Viking Ship Museum, Viking bows and arrows](https://www.vikingeskibsmuseet.dk/frontend/Dokumenter/Arrow_2_EN_02.pdf#page=1).

A cross-era experimental reconstruction of a prehistoric yew bow with a 55 lb draw recorded arrow speeds of approximately 52.1 m/s with a 20 g arrow, 46.8 m/s with 30 g and 42.9 m/s with 40 g. The archaeological context is earlier than the Shieldwall setting, so the results provide a useful physical comparison for a traditional self bow. [Junkmanns et al., Journal of Neolithic Archaeology, 2019, p. 300](https://www.jna.uni-kiel.de/index.php/jna/article/download/169/314/1402#page=18).

The archaeological dimensions and reconstructed measurements establish a starting scale for game parameters. Individual bow strength, arrow mass, release velocity, wind, posture and shooting skill influence range and impact. The effective target-selection distance and observed hit rate require their own calibration. Reliable historical measurements of the exact time to nock, draw and release are limited, and the initial cadence and quiver capacity are explicit authored gameplay estimates.

## Authored baseline and calibration

| Parameter | S16 value |
| --- | --- |
| Bow and quiver | Yew self bow 1.915 m, estimated 441 N reference draw, provisional bow mass 0.85 kg, draw length 0.71 m and quiver empty mass 0.45 kg |
| Arrow | Iron-point projectile 0.78 m, 0.04 kg, nominal launch speed 45 m/s |
| Quiver capacity | 24 arrows, with a scenario-authored initial count of 0–24 |
| Target selection | Visible conscious contact from 2 to 80 m, provisional effective aiming envelope |
| Weapon switch | 30 ticks, or one simulated second |
| Draw, aim and recovery | 45, 15 and 30 ticks at full control, with draw duration enlarged by impaired control |
| Arrowing effort | 0.035 stamina at draw start, 0.010 at release |
| Directional error | Base 0.02 rad cone, widened inversely with individual bow control |
| Physical flight | Gravity 9.81 m/s², four fixed swept substeps per 30 Hz tick, flight ends on contact, arena exit or age limit |

The mass, reference draw length, quiver count and cadence are provisional values. The effective aiming envelope concerns acquisition; an arrow can continue past its target and hit another object or the ground. It follows gravity at its actual velocity. The initial flight model leaves aerodynamic drag and wind to subsequent calibration. The deterministic energy-to-wound mapping creates a puncture with normalized severity clamped to 0.08–0.85 using impact energy in joules divided by 80. The actual anatomical region comes from physical contact. These coefficients belong to the ruleset and are gameplay calibrations.

## Equipment and preparation

A bow-equipped warrior carries its bow, quiver, arrows, sidearm and shield. Remaining arrows contribute their actual mass. Both arms, core wounds and stamina influence bow control. A stowed shield and sidearm retain their carried mass. Shoot visible targets requests bow mode and Engage nearby or shieldwall formation requests melee mode. A transition takes the authored switch interval and waits for any ongoing attack recovery. Both hands are occupied during bow use. The stowed shield is a finite rear-facing disc centered 0.40 m behind the warrior at height 1.16 m. A rear arrow may physically intercept it; frontal protection and bracing require the held shield.

A standing Shoot order acquires a visible conscious target, draws, aims at the latest observed position and releases toward a feasible low ballistic arc. The character turns at a bounded rate and must be aligned with the shot at release. The draw expends stamina once. A release consumes exactly one arrow and expends its additional stamina. A movement, order, lost target, rout, incapacity, or incompatible change can cancel an unfinished preparation. Cancellation retains the quiver count, spent stamina and recovery deadline. An exhausted or targetless archer waits in its standing order. After the last arrow, the archer finishes recovery and switches back to the sidearm and shield. Split and merge preserve character-owned ammunition and equipment state.

Aiming dispersion samples an angular cone at the release using the scenario seed, shooter identity, sequence and tick. The arrow receives a launch position and velocity and continues independently of its shooter and target. Its speed and direction are integrated with gravity on fixed subdivisions; swept segments test the earliest terrain, ground, shield, standing body or fallen body contact. Relative sweeps account for character translation during a flight step. Guard pose and bearing stay fixed for that subdivision. Contact order is deterministic across entity ordering. A released arrow can wound an intervening friendly and uses the same energy and anatomy rules as a hostile contact. Shield and terrain hits stop the initial arrow model. Penetration, deflection, stick-in-world presentation and recovery of spent arrows remain later refinements.

## Authoritative tick and observation

S16 uses the versioned `m3-ranged-v1` ruleset. Each advancing tick executes orders, progresses equipment switching, moves characters and updates movement condition, advances existing bleeding once, then evaluates due releases, projectile and melee contacts without applying fresh wounds. Launched arrows first move on the next tick. The shared damage authority applies the combined fresh wounds once, reconciles each affected command group and its casualties once, advances morale, and then acquires new attacks. An arrow committed before a same-tick fresh injury continues independently. Existing bleeding incapacity prevents a due release. A battle outcome freezes the active world including arrows still airborne.

Friendly observations contain the exact remaining arrows, equipment mode and phase. Visible opponents expose equipment identity and coarse weapon/shot phase, with no quiver count. The current all-visible sandbox exposes projectile poses and bounded ranged event history. The hidden policy suppresses that information and provides no targets for acquisition. S17 will replace these temporary policies with character-derived observations.

The CPU uses the same Shoot order, observations, stamina and quivers. It considers visible targets within the aiming envelope and rejects a conservative observed lane intersecting friendly bodies or known terrain. It chooses the sidearm when a foe closes for melee or ammunition is exhausted, and retains the existing retreat/rally decisions. Earlier S15 decisions retain their original six candidate actions and trace shape.

The renderer uses the original Bow and Quiver meshes and Bow clip, seeking draw, aim and recovery progress from the observation's phase ticks. Separate stowed gear communicates its actual rear/hip locations without hand-bone attachment. Arrow shafts follow observed positions and velocity, contact feedback follows observed ranged events, and pause freezes them with the simulation.

## Distributing targets

Volley Yard uses current friendly draw and aim commitments to choose among comparably good personal shots. It keeps the archer's sight, range, and lane checks, so one clear or materially better shot can still draw the whole volley. Viable commitments persist through draw and aim. Once released, an arrow follows its physical launch and collision path. The earlier targeting rulesets retain their original ordering. [Volley Yard checkpoint](../development/l16-volley-yard-checkpoint.md)

## Arrow effectiveness in combat

The owner reports that arrows feel ineffective in combat. The original archery drill stopped all 12 shots on shields, while the original mixed skirmish recorded arrow wounds on both sides. Four Combined Skirmish seeds produced 166 draw starts and 72 releases. Shields stopped 36 arrows, 19 hit bodies and caused wounds, and 17 missed. Two drawing or aiming actions were still active at the cutoff. CPU orders replaced Shoot during every measured cancellation. Routine Rally accounted for 68 in a single seed. [Original ranged checkpoint](../development/m3-ranged-checkpoint.md) · [L18 qualification](../development/hamlet-yard-and-arrow-effectiveness.md#arrow-effectiveness).

The optional Combined Skirmish ruleset `l18-bow-commitment-v1` lets steady archers finish an ongoing draw before a routine Rally. It checks each active archer’s personally visible target, nominal lane, range and equipment. An unsafe lane, close threat, poor condition or invalidated Shoot order closes the window. Each window lasts at most 80 ticks and protects only the initial cohort. The trial compares CPU order timing with the existing projectile and wound rules. [Matched results](../development/hamlet-yard-and-arrow-effectiveness.md#finish-viable-draws).
