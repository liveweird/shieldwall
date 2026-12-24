# Leadership, morale and individual agency

S14 introduces `m2-leadership-morale-v1`, inheriting the shieldwall, melee, injury, condition and checked movement rules of S13. Expertise, morale and recovery history belong to the individual character. The command group remains a mutable ownership arrangement.

## Historical framing

The initial Norse-inspired setting uses the descriptive role **Retinue leader** and the Norwegian title **Hersir** for a representative local leader, alongside individual leadership expertise. Archaeological and historical research argues that small retinues and ties between companions and leaders were important constituents of Viking-Age martial institutions. Such groups varied in size and organisation. [Raffield et al., Warrior institutions and martial networks in Viking-Age Scandinavia (2025)](https://uu.diva-portal.org/smash/get/diva2%3A1951101/FULLTEXT01.pdf). [Raffield, Greenlow, Price and Collard, Ingroup identification, identity fusion and the formation of Viking war bands (2016)](https://doi.org/10.1080/00438243.2015.1100548).

Historical discussion of the Norwegian hersar places the role within local authority in the Viking Age, with changes to royal relationships and titles in the eleventh century. The role labels are representative for the initial setting and support later region-specific profiles. [Governmental Order in Early Medieval Iceland, discussion of Norwegian hersar](https://viking.ucla.edu/publications/articles/governmental_order.pdf#page=15).

The numerical model is a gameplay calibration. The historical research does not supply morale thresholds or reaction rates for individual warriors.

## Leadership and support

Each character has authored expertise from zero to one and may have a presentation role. A group selects its highest-expertise steady or shaken, non-incapacitated member as leader. Equal expertise is resolved by entity identifier. The influence on an individual depends on the leader's condition and linear falloff within 8 m. A shaken leader has reduced effectiveness. Influence requires current group membership, and expertise remains with the character when a group splits or merges. Titles do not determine expertise.

The model also derives companion support from up to two eligible groupmates within 2 m. The observed group cohesion combines support and influence over active members, with routing and recovering members contributing zero to the group's coordinated cohesion. Leader influence improves formation coordination up to the existing physical movement allowance. An unled steady warrior begins at 65% of that allowance for synchronized reformation, with influence increasing the factor toward 100%. Shaken warriors use a reduced 50–80% coordination range. All effective steps pass the existing physical checks.

## Individual morale lifecycle

Normalized morale is a character condition field, separate from wounds and stamina. The runtime exposes status, transition tick, local leader influence and companion support to the owning faction. A visible opposing contact exposes behavioral status. Exact opposing morale and expertise remain private. Under the hidden-contact policy opposing positions cannot contribute to morale pressure or route selection.

| Status | Behavior |
| --- | --- |
| Steady | Obeys movement and offense orders and braces when physically eligible. |
| Shaken | Obeys movement/withdrawal and may brace, declines offensive attacks and coordinates more slowly. |
| Routing | Leaves the ordered movement roster and autonomously seeks safety while remaining a member of its command group. |
| Recovering | Holds at the actual location while recovering and rejoins ordered movement once steady. |

Morale loss depends on permitted nearby threats, fatigue, injury, new casualties and local routing allies. An injury applies a one-time shock. The loss of a nearby leader creates a stronger local shock than the loss of an ordinary companion. Nearby friendly groups receive reduced casualty and routing pressure. Retained bodies do not trigger repeated shocks. Routing-ally pressure uses the previous tick's routing states to avoid iteration-order cascades. Safe routers and recovering warriors can calm down in proximity to other routers, so they cannot trap each other in perpetual panic.

Initial values and coefficients are provisional, shared across player and opponent factions:

| Parameter | Value |
| --- | ---: |
| Leadership radius | 8 m |
| Companion support radius | 2 m |
| Threat, casualty and routing-ally radius | 6 m |
| Enter shaken | 0.45 |
| Enter routing | 0.20 |
| Routing recovery | 0.40 and 90 consecutive safe ticks |
| Return from recovering to steady | 0.60 and 150 additional safe ticks |
| Return from shaken to steady | 0.60 and 90 consecutive safe ticks |
| New wound shock | 0.20 × wound severity |
| Own-group casualty / leader casualty | 0.08 / 0.20 |
| Nearby other friendly group casualty | 0.04 |
| Unassisted safe recovery | 0.00025 per tick |
| Added leadership / support recovery | 0.00030 × influence / 0.00015 × support per tick |
| Added rally recovery | 0.00075 × influence per tick |

Recovery requires consecutive perceived-safe time. New nearby threats and injury or casualty shocks interrupt recovery. Routed or recovering characters do not attack or brace. The melee engine resolves simultaneous hits and casualty membership changes first, then morale, then eligible new attack commitments. Interrupted wind-ups preserve their existing recovery deadline. Movement reflects the new state on the following tick.

## Routing and rally

An individual router is still owned by exactly one command group while conscious. Its movement participation is suspended during routing and recovery. Actual positions, offsets, path plans, traffic reservations and movement eligibility are reconciled whenever ordered participants change. Morale transitions preserve structure revision and character identity. Actual casualties and split/merge operations retain their existing revision semantics. A group with no ordered participants reports `blocked / morale`.

Routers select a bounded route to a position away from the nearest permitted threat, initially within the 6 m danger radius. The existing static route planner provides singleton waypoints. The search tries a finite set of directions toward an endpoint up to 8 m away within the arena. Routes are cached and retried at 45-tick intervals, with at most four new router route plans per tick. When safe, the router stops. If an obstacle or another warrior prevents escape, the router remains present and vulnerable. All routing steps use the same condition-limited displacement, Rapier sweep, dynamic character separation, accepted-sweep and stamina rules as normal group movement. No character vanishes at the edge of the arena.

Rally is a standing group order. It stops planned offensive intent and ordered locomotion, and improves the safe morale recovery of members through eligible nearby leaders. Routers continue taking their own physically checked escape steps. Repeated rally commands confer no instant benefit or reset. Recovered characters remain at their actual positions until the player issues a subsequent move or form command. Wounds persist throughout.

The interface shows friendly leader markers, routing/recovery indicators, group leader, ordered membership, cohesion, morale and local influence. The selected-group route estimate uses the actual ordered participants. This is the initial individual-agency foundation for S15's commander AI and battle result, followed by directional perception and richer risk assessment.
