# Messenger Gate

Messenger Gate adds physical order delivery to the optional commander rules. The commander can speak to a nearby recipient or hand an order to a designated runner. A solid wall separates the Reed command post from its line. The line waits about 19 m away, beyond the normal voice range. A 2.4 m gate gives the runner a physical route across the wall.

## Dispatch and receipt

A remote group order can select courier delivery. Acceptance reserves the runner and schedules handoff for the next tick. The commander and runner must be conscious and close enough to hand over the message along a clear path. The receiver's current identity, group revision and rendezvous position are bound at handoff. The recipient keeps its installed order while the runner travels. While carrying an assignment, the runner uses the normal infantry movement and condition rules, including collision, morale and combat.

A successful receipt requires the same eligible receiver within 2 m and a clear handoff path. The simulation resolves movement, casualties and morale before checking receipt. A delivered order installs on that tick and can start moving the line on the following tick. An occupied runner route can recover within the fixed travel deadline. Incapacity, routing, invalid membership or a missed rendezvous resolves the attempt. The original commander can be lost after a successful handoff while the runner continues carrying the order.

Each faction can use one remote channel at a time. A runner carries one fixed assignment and can receive local movement again after it completes. The faction sees its own messenger, rendezvous and bounded delivery history. The opposing faction observes the messenger through the existing visual contact rules.

## Moving recipients

The Messenger Pursuit drill extends Messenger Gate under a separate ruleset. First send the line on a march by voice. Then dispatch the runner with a new destination while the line is still moving. The runner follows the same receiver and updates the rendezvous as the receiver moves, using ordinary infantry routes. The pending message retains its contents, receiver, group revision and original deadline. The line keeps marching under the voiced order until it receives the courier's instruction. A stale target group or an ineligible receiver ends the attempt.

Keep the fixed rendezvous in the original Messenger Gate ruleset. In the pursuit ruleset, the owning faction's rendezvous display follows the runner's latest itinerary. A delivered order and the runner's subsequent return are separate lifecycles. The order becomes terminal at receipt. The planned return and recall slice governs the runner's movement after that point. A new assignment requires another valid handoff with the commander. [Messenger Pursuit checkpoint](../development/l06-messenger-pursuit-checkpoint.md)

## Drill controls

Try a direct call from the starting post, then send the runner across the gate. The **Guarded** version puts an engaging enemy watch at the opening. The same normal melee and morale systems determine interception. A conscious runner can be moved back to the command post with a local order after completion.

L06 also covers automatic return, recall, reassignment, delivery of regroup commands, commander succession and CPU planning.
