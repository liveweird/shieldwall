# Messenger Gate

Messenger Gate adds physical order delivery to the optional commander rules. The commander can speak to a nearby recipient or hand an order to a designated runner. A solid wall separates the Reed command post from its line. The line waits about 19 m away, beyond the normal voice range. A 2.4 m gate gives the runner a physical route across the wall.

## Dispatch and receipt

A remote group order can select courier delivery. Acceptance reserves the runner and schedules handoff for the next tick. The commander and runner must be conscious and close enough to hand over the message along a clear path. The receiver's current identity, group revision and rendezvous position are bound at handoff. The recipient keeps its installed order while the runner travels. While carrying an assignment, the runner uses the normal infantry movement and condition rules, including collision, morale and combat.

A successful receipt requires the same eligible receiver within 2 m and a clear handoff path. The simulation resolves movement, casualties and morale before checking receipt. A delivered order installs on that tick and can start moving the line on the following tick. An occupied runner route can recover within the fixed travel deadline. Incapacity, routing, invalid membership or a missed rendezvous resolves the attempt. The original commander can be lost after a successful handoff while the runner continues carrying the order.

Each faction can use one remote channel at a time. A runner carries one fixed assignment and can receive local movement again after it completes. The faction sees its own messenger, rendezvous and bounded delivery history. The opposing faction observes the messenger through the existing visual contact rules.

## Moving recipients

The Messenger Pursuit drill extends Messenger Gate under a separate ruleset. First send the line on a march by voice. Then dispatch the runner with a new destination while the line is still moving. The runner follows the same receiver and updates the rendezvous as the receiver moves, using ordinary infantry routes. The pending message retains its contents, receiver, group revision and original deadline. The line keeps marching under the voiced order until it receives the courier's instruction. A stale target group or an ineligible receiver ends the attempt.

Keep the fixed rendezvous in the original Messenger Gate ruleset. In the pursuit ruleset, the owning faction's rendezvous display follows the runner's latest itinerary. [Messenger Pursuit checkpoint](../development/l06-messenger-pursuit-checkpoint.md)

## Return and recall

The Messenger Return drill separates a packet's outcome from the runner's next movement. Receipt finishes the original command once and starts a physical return. The runner follows the commander, or returns to the original handoff point if the commander is unavailable. The return has its own travel deadline and can fail independently of a successful delivery.

The commander can recall a reserved courier command. Recall uses the existing next-tick local control order and cancels an undelivered packet before receipt processing. A runner who has already received the packet returns empty-handed. An order the recipient already received stays installed.

Voice can use the remote channel while the runner returns. A fresh courier assignment requires the runner to finish returning and reach the commander for another handoff. The reassigned runner carries a new packet. The old packet's outcome and history stay intact. The owning faction sees the latest return separately from its packet history.

## Regroup delivery

The Messenger Regroup drill delivers split and merge orders through the delayed command channel. A split binds one receiver. A merge binds one receiver in each of its two groups, with both group revisions captured. A voice merge needs both to hear the entire utterance. A courier visits the selected group first and then delivers to the source group. Both continue their current orders and retain their members until the second acknowledgement.

Before execution, the authority checks both memberships and the original receivers again. If a revision changes, a receiver becomes unavailable, or the original deadline expires, the regroup fails without applying either part. A successful regroup uses the ordinary atomic group operation. Warriors retain their world positions and condition. The resulting group holds as it does after a local split or merge.

## Commander succession

The scenario can give a faction an ordered roster of eligible replacement commanders. Command passes when the current individual is permanently incapacitated. A temporary rout interrupts their availability and leaves the role assigned. If no eligible successor is available, command stays vacant.

Unfinished speech and packets still awaiting handoff end when their original issuer loses command. Packets in the runner's custody continue to their bound recipients with the original issuer recorded. A returning runner follows the active commander when available. The return record retains the packet issuer and names its current target commander separately.

The owning faction sees who holds command, the latest loss and its tick. Authored command and courier groups retain their memberships. [Messenger Succession checkpoint](../development/l06-messenger-succession-checkpoint.md)

## CPU delegation

With the optional CPU commander rules, tactical groups use the same timed voice calls and physical courier handoffs as player groups. The CPU chooses a candidate from its faction observation and checks voice range, bearing and interruptions against its known map and weather. It can turn or reposition its commander, bring the runner closer, or wait for a pending delivery to resolve. A local staging instruction leaves the tactical order available for the next decision.

The commander, runner and authored successors keep their service roles. The CPU uses the current commander association after battlefield succession. The normal submission and delivery rules handle acknowledgements, failures and return. [CPU Messenger checkpoint](../development/l06-cpu-messenger-checkpoint.md)

## Drill controls

Try a direct call from the starting post, then send the runner across the gate. The **Guarded** version puts an engaging enemy watch at the opening. The same normal melee and morale systems determine interception. A conscious runner can be moved back to the command post with a local order after completion.
