# Water transport

L02 covers boats and ferries that let warriors cross beyond their wading limits. The first drill exercises a passenger shuttle. The remaining work covers cargo, broader vessel routing, vessel damage and loss, and the corresponding skirmish rules. [Backlog](../../tasks/todo.md#later-milestones) · [Terrain and water rules](terrain.md#current-and-submerged-footing)

## First ferry drill

Use the deep channel of a ford with two authored landings, one ferry and one infantry group. The player stages the group beside the near landing, boards, selects the other landing, crosses, disembarks and moves inland with a normal infantry order. A round trip exercises both landings. An ordinary Move across the deep channel should fail for that group. A separate occupied-landing case should leave the ferry docked with its passengers aboard until shore space is available.

The player commands a double-ended shuttle on an authored straight corridor in still water. Its provisional 4.8 × 2.4 m hull sits at the water surface, with a deck 0.35 m above it. The clearance uses the full-load minimum depth of 0.75 m. The profile carries up to four passengers and 320 kg, including each passenger's equipment and ammunition. It crosses at 2.4 m/s and reserves 30 ticks for either shore transfer. These are gameplay parameters for the drill. [Draft transport precedent](draft-transport.md)

## Transfer and movement rules

- **Landings.** Each landing has a stable ID, a berth pose, and a transfer path to infantry staging slots. A transfer requires the ferry stopped at the berth and the path, deck and shore slots clear. Check both landings against terrain and hull clearance when loading the scenario.
- **Boarding.** Reserve capacity for the whole group before moving anyone aboard. Revalidate group revision, staging range, capacity and clearance at execution. Commit to deck slots atomically. Use current equipment and ammunition mass in the capacity check.
- **Crossing.** The ferry owns passenger movement while they are aboard. Passengers retain identity, condition, equipment and group membership. They keep a physical position at their deck slot, derived from the vessel pose. The ferry moves by fixed ticks through the authorized corridor. Swept hull clearance checks the water surface, depth, solids and occupancy before committing a step.
- **Disembarking.** Reserve and revalidate all receiving slots as one transfer. An occupied shore leaves everyone aboard, with a visible status explaining the wait. Once slots clear, commit the transfer once and restore normal infantry movement authority. Cancelling a pending transfer releases its reservations and leaves the group under its current movement authority.
- **Commands and observations.** The scheduled command envelope handles stale revisions, duplicate commands and conflicting reservations. A group with a ferry reservation cannot move or regroup until that authority is released. Faction observations expose the owner's transfer, capacity and route status. Opponents see the hull and each passenger through ordinary sight rules. A remembered hull keeps its last observed pose and tick.

Whole-group transfers and group control of the shuttle are provisional choices. Progressive boarding needs explicit control and cancellation rules for a group split between land and deck. The contested crossing uses one assigned relief operator. A broader boatman or passenger-powered vessel design needs an operator rule, including how injury or loss affects the crossing, before assigning historical vessel capabilities.

## Cargo shuttle

Two passengers deliver a 96 kg supply crate between the same two landings. An aboard group can load the crate from the docked ferry's landing or unload it to that landing's cargo slot. A cargo transfer reserves the crate, its destination and the controlling group for 30 ticks. The crate stays at its source until the transfer commits. If the receiving space is occupied, the crate stays aboard until its path and slot clear. Cancelling leaves the crate in its current location. The crew can leave a delivered crate ashore or leave an onboard crate on the ferry for another boarding party.

The crate uses a dedicated deck bay and counts against the 320 kg limit alongside people, equipment and ammunition. It occupies space on land. The ferry uses the same full-load clearance depth for both passenger and cargo drills. The crate mass, deck bay and transfer time are provisional gameplay parameters. Own cargo observations show the authoritative location and transfer. An opponent receives a visible or remembered crate pose through ordinary sight rules.

## Reed Shoal channel

Reed Shoal leaves too little water under the hull on the direct course. The authored east channel uses two intermediate waypoints. The player still chooses the destination landing. The ferry follows the same points in reverse on the return.

The shuttle turns in place before each leg and aligns with the authored berth before docking. This drill uses a provisional 90° per second turn rate. The clearance check for a turn uses a square that contains the hull at every angle. A straight leg uses the continuously swept hull rectangle against the terrain. Both checks use the same full-load draft limit and are verified during scenario initialization and movement. When an obstruction stops a turn or leg, the ship keeps its pose, crew and cargo and retries on subsequent ticks.

## Dockside damage and evacuation

Quay Fire starts with a damaged shuttle moored at the south landing. The same two-person crew brings the crate aboard before a scripted shore fire heats the hull. Shared fire sampling controls the provisional integrity loss. The ship stays at the berth throughout this drill.

If the hull reaches zero integrity, fire resolves before commands and transfer commits on that tick. A boarding reservation is released with the group still ashore. An interrupted cargo transfer leaves the crate in its source location. An aboard manifest becomes an automatic evacuation request. The crew leaves together once the receiving paths and slots clear. A blocked evacuation keeps all passenger identities and positions aboard the stationary wreck. The wreck continues to occupy its hull footprint and carries any loaded crate after the crew leaves.

The ordered crew can move again after evacuation. The owning faction sees hull integrity and the pending evacuation. Other factions receive the intact or destroyed state only under the usual sight rules.

## Underway rescue

Midchannel Rescue compares an intact crossing with a shuttle that loses propulsion in deep water. The stopped hull retains its cargo. A relief ferry approaches alongside, takes the stranded crew aboard as a separate group, and returns it to shore. The occupied variant keeps the crew aboard until the receiving shore clears. [Underway rescue design](ferry-underway-loss.md) · [Midchannel Rescue checkpoint](../development/l02-ferry-rescue-checkpoint.md).

Contested Crossing puts a shore fight at the receiving bank. A CPU-controlled relief operator can recover stranded reinforcements through the same orders as the player. Ferry loss denies the crossing and the shore fight still decides the result under the skirmish rules. [Contested crossing](ferry-contested-crossing.md).

## Implementation sequence

1. **Define the boundary.** Specify the vessel, landings, corridor, passenger manifest and command lifecycle in a new ruleset. Add schema tests for invalid corridors and berths, over-capacity inputs and commands with conflicting authority. Regenerate types before integrating the session and Worker. [Battle protocol](../architecture/battle-protocol.md)
2. **Prove the authoritative round trip.** Stage, board, cross, unload and move inland in a tick-stamped headless drill. Test a blocked berth and occupied landing, cancellation or regroup before boarding, a capacity boundary and a hull route that runs aground. Check that the same existing entity IDs appear exactly once after every transfer.
3. **Expose the same drill in the browser.** Show the ferry, landings, capacity, attached infantry and pending or blocked transfer status through faction observations. Drive the headless sequence through the Worker with ordinary input, including a restart and an occupied landing that later clears.
4. **Review and qualify.** Replay complete trips and traces ending during boarding, crossing and blocked unloading. Compare equal ticks through pause, 1×, 2× and 4×. Repeat representative M3, M5 and L01 legacy replays byte for byte. Run container verification, browser regressions and reference Mac playthroughs. Review movement exclusivity, reservation cleanup and observation boundaries before extending coverage to cargo or vessel loss.
