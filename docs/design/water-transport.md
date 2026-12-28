# Water transport

L02 covers boats and ferries that let warriors cross beyond their wading limits. This proposal scopes the first playable ferry drill. The rest of L02 retains cargo, vessel damage and loss, broader vessel routing and the corresponding skirmish rules. [Backlog](../../tasks/todo.md#later-milestones) · [Terrain and water rules](terrain.md#current-and-submerged-footing)

## First ferry drill

Use the deep channel of a ford with two authored landings, one ferry and one infantry group. The player stages the group beside the near landing, boards, selects the other landing, crosses, disembarks and moves inland with a normal infantry order. A round trip exercises both landings. An ordinary Move across the deep channel should fail for that group. A separate occupied-landing case should leave the ferry docked with its passengers aboard until shore space is available.

The proposed first ferry is a player-commanded shuttle on one authored corridor. The draft transport system supplies patterns for fixed-tick movement, occupancy and contact memory. The ferry needs its own hull geometry and water-surface pose. Its profile specifies clearance, minimum depth at the loaded draft, capacity by passenger count and carried mass, and a travel speed for the authored corridor. The first drill can use a sheltered corridor with still water while the behavior of vessels in current is designed. [Draft transport](draft-transport.md)

## Transfer and movement rules

- **Landings.** Each landing has a stable ID, a berth pose, and a transfer path to infantry staging slots. A transfer requires the ferry stopped at the berth and the path, deck and shore slots clear. Check both landings against terrain and hull clearance when loading the scenario.
- **Boarding.** Reserve capacity for the whole group before moving anyone aboard. Revalidate group revision, staging range, capacity and clearance at execution. Commit to deck slots atomically. Use current equipment and ammunition mass in the capacity check.
- **Crossing.** The ferry owns passenger movement while they are aboard. Passengers retain identity, condition, equipment and group membership. They keep a physical position at their deck slot, derived from the vessel pose. The ferry moves by fixed ticks through the authorized corridor. Swept hull clearance checks the water surface, depth, solids and occupancy before committing a step.
- **Disembarking.** Reserve and revalidate all receiving slots as one transfer. An occupied shore leaves everyone aboard, with a visible status explaining the wait. Once slots clear, commit the transfer once and restore normal infantry movement authority. Cancelling a pending transfer releases its reservations and leaves the group under its current movement authority.
- **Commands and observations.** Use the scheduled command envelope and check for stale revisions, duplicate commands and conflicting reservations. The proposed first slice blocks regrouping of passengers while aboard. Expose own transfer, capacity and route status through faction observations. Opponents receive vessel and passenger information only under the applicable visibility rules.

The first drill assumes whole-group transfers and gives the selected group control of the shuttle. These are provisional choices. Progressive boarding needs explicit control and cancellation rules for a group split between land and deck. A dedicated boatman or passenger-powered vessel needs an operator rule, including how injury or loss affects the crossing. Set those rules before adding contested crossings or assigning historical vessel capabilities.

## Implementation sequence

1. **Define the boundary.** Specify the vessel, landings, corridor, passenger manifest and command lifecycle in a new ruleset. Add schema tests for invalid corridors and berths, over-capacity inputs and commands with conflicting authority. Regenerate types before integrating the session and Worker. [Battle protocol](../architecture/battle-protocol.md)
2. **Prove the authoritative round trip.** Stage, board, cross, unload and move inland in a tick-stamped headless drill. Test a blocked berth and occupied landing, cancellation or regroup before boarding, a capacity boundary and a hull route that runs aground. Check that the same existing entity IDs appear exactly once after every transfer.
3. **Expose the same drill in the browser.** Show the ferry, landings, capacity, attached infantry and pending or blocked transfer status through faction observations. Drive the headless sequence through the Worker with ordinary input, including a restart and an occupied landing that later clears.
4. **Review and qualify.** Replay complete trips and traces ending during boarding, crossing and blocked unloading. Compare equal ticks through pause, 1×, 2× and 4×. Repeat representative M3, M5 and L01 legacy replays byte for byte. Run container verification, browser regressions and reference Mac playthroughs. Review movement exclusivity, reservation cleanup and observation boundaries before extending coverage to cargo or vessel loss.
