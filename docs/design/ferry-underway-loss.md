# L02 underway ferry loss and rescue

Status: implemented in Midchannel Rescue. This extends [Water transport](water-transport.md) and its [dockside evacuation rules](water-transport.md#dockside-damage-and-evacuation).

## First rescue drill

Recover the crew of a loaded ferry that loses propulsion in deep water. The failed ferry stays afloat, retains its cargo and occupies its final hull footprint. A second ferry approaches along a marked route and stops alongside. Its crew secures a short plank and brings the stranded group aboard. The rescue ferry brings them to a normal landing, where they can return to infantry movement.

Use the existing provisional shuttle profiles, a two-person stranded group, one relief operator and the existing supply crate. Use matched controls with an intact shuttle and with a scripted loss at a reachable rescue station. Both variants use the same hulls, crews, route and current. Place the station where the infantry traversal predicate fails for the entire transfer area. Check that the retained cargo and ship poses remain observable after the rescued group returns ashore.

The scripted failure arms at an authored tick and resolves as the loaded shuttle reaches the station. This lets the player stage, board and depart at their own pace. The relief operator boards at a separate berth, approaches the station along a parallel route, and returns to that berth after transfer. The fixed-heading approach reverses to back away from the wreck. Both decks meet the plank at the same height.

## Authority and collision

- Resolve loss in the same fixed-tick phase as Quay Fire hull damage, before due orders and vessel movement. If loss and arrival coincide, the loss occurs at the last committed pose. Enter a terminal `disabled` vessel phase with zero speed. Clear the destination, route leg and berth claims while preserving the hull pose, collision footprint and manifests. The active `cross-ferry` command becomes `cancelled` once with reason `ferry-unavailable` on the loss tick. A vessel already fully docked uses the existing dockside evacuation rules.
- Keep each stranded warrior attached to the wreck in the same deck slot and group. Wounds, stamina, equipment and ammunition remain attached to that warrior. The stranded group can request or cancel the rescue transfer while its land movement and regrouping remain unavailable. The relief operator's group controls rescue navigation. A failed transfer leaves all stranded warriors under the same wreck authority.
- Keep the rescued group independent and attach it as a second manifest after transfer. Use vessel-wide stable deck slot IDs with disjoint assignments across attached and reserved manifests. Count the operator, all reserved or attached passengers, their carried equipment and any onboard cargo against capacity. At the landing, the rescued group orders its own disembarkation. The relief operator remains aboard until that manifest is ashore.
- Use authored approach waypoints with the ordinary swept hull depth, solid and occupancy checks. Treat every other ferry's authoritative hull footprint as a solid during translation and turns. The alongside pose requires non-overlapping hulls and defined plank endpoints at the deck edges. Validate a character-radius sweep between the source and receiving slots along the plank, including terrain, hull edges, cargo and other actors. At a different wreck pose the authored approach may be unavailable, in which case the group stays aboard.
- The transfer order names both vessels. Verify common ownership, the stranded group's current revision and wreck authority, and the relief operator's current control at submission and commit. Reserve both vessels and the stranded group while the hulls are stationary and aligned and receiving capacity is available. If the path or assigned slot is obstructed, the transfer waits and accrues time only while clear. Recheck paths, slots, capacity and authority before moving anyone. Cancellation, rescue-hull loss or stale authority releases the reservation and leaves each warrior at their source. After 30 clear ticks, a valid commit switches every member's authority and deck pose together, then releases the reservations.
- Keep the crate on the wreck. Its location and occupancy update from the same authoritative hull pose, including when both vessels are alongside. At the landing, an occupied shore holds the rescued group on the rescue ferry until every receiving slot is clear. Infantry movement becomes available when the entire group disembarks.

## Observations and skirmish use

The owner needs the cancelled crossing result, current wreck status, rescue approach, pending transfer state and the group's current vessel. The preview uses authored geometry and faction observations. Hidden occupancy can stall execution under a generic status. Other factions receive the wreck, rescue ferry, warriors and cargo through ordinary line of sight. A hidden loss or transfer leaves each remembered contact at its previously observed pose, state and tick. Replay records the terminal crossing outcome, both manifests, pending reservations and the crate's exclusive location.

For a future contested crossing, a stranded warrior remains alive and physically present. Combat and morale use ordinary condition and observation rules once deck engagement is supported. Loss denies the route and can delay reinforcements without resolving the battle on its own. The first rescue drill measures the recovery sequence separately from the skirmish outcome. Resolve the combat availability of stranded groups, rescue orders for the CPU and the effect of sinking before enabling this in skirmishes.

## Acceptance

| Trial | Expected result |
| --- | --- |
| Intact shuttle and underway loss | The intact shuttle reaches its original landing. On the loss tick, the other hull stops at its last legal pose in `disabled` phase. Its cross order emits exactly one `cancelled` outcome with reason `ferry-unavailable`. The crew and crate remain attached. |
| Clear rescue | The relief ferry approaches and stops alongside without either hull intersecting the other. The operator and two rescued warriors occupy three distinct slots. Each rescued warrior has one identity and one movement authority. Both groups retain their original IDs. |
| Blocked or over-capacity rescue | A blocked path or occupied deck slot prevents any transfer. Clearing the obstruction permits one commit. Insufficient capacity, invalid ownership, loss of the relief hull, or cancellation preserves the stranded manifest. |
| Occupied receiving shore | Both groups stay aboard until the rescued group can land as a unit. The rescued group can move inland afterward, and the original crate remains on the wreck. |
| Hidden loss and transfer | The opposing faction's last-seen hull and warrior contacts remain at their last observations until ordinary sight reacquires them. A hidden blocker leaves the route preview unchanged. |
| Pause, speed and compatibility | Pause freezes the pending timer. At matched ticks, 1× and 4× produce equal observations and results. Replays captured before loss, while stranded, during transfer and after landing reproduce exactly. Existing passenger, cargo, Reed Shoal and Quay Fire traces remain byte-identical. |

Use a new opt-in ruleset. Specify the boundary in the battle schema and protocol before regenerating types. Use the existing containerized `docker compose run --build --rm tools pnpm verify` and `docker compose run --build --rm browser pnpm test:browser` checks, plus exact replay and a reference Mac playthrough on both renderer settings. Exercise blocked recovery and cancellation at the tick immediately before commit in the session tests.

The drill assumes the disabled hull remains afloat and the relief group has capacity for the entire stranded group. Swimming, sinking, drift, tow dynamics, partial transfers, salvage and combat on moving decks need their own rules. Decide later whether a competitive rescue window should come from the battle time limit, hazard progression or both.
