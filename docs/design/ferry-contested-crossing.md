# L02 contested crossing

Contested Crossing implements these provisional rules. It builds on Midchannel Rescue. [Contested Crossing checkpoint](../development/l02-contested-crossing-checkpoint.md) · [Midchannel Rescue checkpoint](../development/l02-ferry-rescue-checkpoint.md)

## Drill setup

A loaded shuttle carries a two-warrior reinforcement group to a fight on the far bank. Its faction already has infantry on that bank and a separate relief operator staged at a second berth. The opposing infantry can fight for the landing approaches. Both the intact shuttle and the relief ferry can put reinforcements ashore on the contested bank. The relief ferry returns to its own berth after rescue.

Use the existing shuttle profile, supply crate, deep-water restriction and authored rescue station with a parallel relief approach. The reinforcement group keeps control of the shuttle until it fails. In the loss variants, use the same scripted propulsion failure as Midchannel Rescue when the shuttle reaches the station. Afloat hulls keep their occupants, and the wreck keeps the crate and blocks its footprint. Keep shore combat to the shared infantry melee and morale rules for this drill. Swimming, sinking, drift, deck combat, boarding by enemies, salvage and new sources of hull damage stay deferred.

The player can run the transport and shore defense against a CPU opponent. A matched headless run gives the transport faction to the CPU. Use an authored opening for the assigned shuttle and operator groups through ordinary staging, boarding, loading and crossing orders. This gives both runs the same starting problem without requiring the CPU to plan arbitrary ferry routes or choose a crossing force.

## Stranded crews

Warriors keep their group, deck slots, equipment, ammunition and condition. They remain visible under ordinary sight rules. While a group is aboard either ferry, infantry movement, regrouping, attack and rally orders are unavailable. Melee takes place between warriors on shore. Movement from morale also waits for shore authority. Preserve normal condition updates and any existing wounds through the crossing and rescue.

Once an intact friendly relief ferry is aligned alongside, the stranded group may order the whole-group transfer while at least one member is conscious. It can cancel a pending transfer. The relief operator controls approach and return. The transfer includes the entire manifest and commits after 30 clear ticks with current authority, alignment, capacity and clearance. It preserves one identity and one movement authority per warrior. The rescued group orders its own disembarkation and can rejoin the shore fight once the whole group lands. An occupied receiving path or slot keeps the group aboard under the existing wait rule.

## CPU rescue

Start a rescue on the normal CPU decision cadence when all of the following hold:

- The battle is ongoing. The faction's current observations show its shuttle disabled at the authored station and a stranded group with at least one conscious warrior.
- The assigned relief operator is conscious and controls an intact friendly ferry at the authored berth. Its observed spare seats and load allowance can take the entire stranded manifest, including equipment and ammunition. An accepted or active order already handling either group prevents a duplicate rescue order.
- Known geometry and current observed occupancy allow the approach and the return landing. A visible obstruction in the receiving path or slots holds launch until it clears. A stale enemy contact alone does not veto launch.
- The public battle clock leaves at least the estimated rescue duration on the decision tick. Use the existing battle deadline as the rescue window.

For the provisional estimate, add the approach and return travel ticks. Round each leg's travel time up to a whole tick using the shuttle profile speed. Add the profile's two transfer intervals (30 ticks each), one tick for the initial order to execute and one CPU decision interval (10 ticks) for each of the three follow-up orders. This budgets for the ordinary command cadence and a clear route.

Use the same orders as the player. The operator submits `approach-ferry-rescue`. When the relief ferry is alongside, the stranded group submits `transfer-ferry-rescue`. After transfer commits, the operator submits `return-ferry-rescue`. Once docked, the rescued group submits `disembark-ferry`. Give these two groups to the rescue sequence while it has a viable commitment so the shore planner leaves their command slots free. The shore groups continue their ordinary fight.

Advance from observed state and terminal command feedback. A temporary obstruction during an accepted order uses the existing wait and clearance rules. A cancellation or invalid authority ends that attempt. Reconsider a failed step when the relevant observed prerequisite changes. Keep the CPU on faction observations, authored map geometry and its own command feedback. The authority rechecks actual occupancy, capacity and ownership, and a hidden blocker can stall an already accepted order under a generic status.

The relief operator must remain conscious and retain command authority through approach, alongside transfer and return. If the operator loses authority, cancel the affected order once with `ferry-unavailable`, release its reservations and stop the relief ferry at its last committed pose. Each manifest stays with its current hull. If the relief ferry is already docked, the rescued group can still disembark under its own authority. The drill provides one operator and no replacement.

## Skirmish outcome

Ferry loss cancels the crossing once with `ferry-unavailable`. It costs the route and delays or denies those reinforcements. The loss itself causes zero casualties and awards no victory or objective points. Landing a rescued group restores its ability to fight and can change the land battle.

Keep the existing skirmish threshold based on the starting conscious combatants, the break grace period and the terminal ordering. For this ruleset, conscious embarked warriors still count for incapacity. Only conscious, steady combatants ashore count against the sustained break threshold. Apply the same rule during the intact crossing, while stranded and on the relief ferry. Evaluate the result after transfers, combat and morale for that tick. A landing can clear the break timer on the tick the grace interval would expire if the faction finishes that tick above the threshold. A faction whose shore force stays broken can lose after the normal grace interval even while its crew survives afloat.

Keep incapacity, sustained break and the battle time limit in their existing priority order. A battle that reaches the time limit without an earlier outcome draws. The normal terminal tick closes any pending rescue, leaves each warrior at the last committed location and latches the result. Record crossing, rescue and landing results separately from the skirmish result so a saved crew can still lose the battle.

## Acceptance

| Trial | Expected result |
|---|---|
| Intact crossing | Run the same shore opening and reach the original landing. The crew contributes to the steady force only after it lands. Neither rescue order nor rescue reservation appears. |
| Loss and CPU rescue | The crossing cancels once and the battle continues. The CPU issues the four rescue orders after observing the required state at each step. The group returns to the fight with the same IDs and condition history, and the crate stays on the wreck. |
| Contested landing | Visible occupancy holds a launch and clearing it permits a rescue. In a paired case, an unobserved blocker leaves the launch decision unchanged and stalls disembarkation until clearance. A scripted blocker withdrawal after launch lets the pending order commit exactly once. |
| Rescue unavailable | Exercise insufficient capacity and an incapacitated operator before launch. The CPU avoids repeated submissions and the crew remains afloat. In a clear pair at the same decision tick, the CPU launches with exactly the estimated time remaining and holds with one tick less. |
| Operator authority lost during rescue | Exercise loss during approach, during transfer and during return. The active order cancels once, the relief ferry holds its last pose and any reservation clears. The crew stays on the wreck before transfer commits and on the relief ferry afterward. |
| Shore force incapacitated | With all shore combatants incapacitated and a conscious crew afloat, the faction can lose by sustained break after the grace period while its opponent stays above its threshold. In the paired case with everyone incapacitated, it loses immediately by `opponent-incapacitated`. An unresolved control reaches the normal time-limit draw. |
| Rescue near resolution | A landing that restores the steady force above threshold on the tick the grace period would expire resets the timer. In the paired case, a pending transfer or blocked landing at battle end releases its reservation without moving anyone and produces one terminal result. |

Keep the scenario seed, rosters and authored geometry matched across runs, varying the loss or obstruction under test. Capture loss, approach, transfer, return and ashore ticks alongside the steady force counts and the terminal reason. Qualify exact replays before loss, while stranded, during transfer and at battle end. Check equal-tick results at 1× and 4× and run the player path through the Worker. Define the opt-in ruleset in the battle schema and protocol before regenerating types. Keep archived ferry and skirmish traces byte-identical.
