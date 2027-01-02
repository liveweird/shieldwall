# World and Combat Playtest

The January 1 playtest combines the fitted Reed and Hill roster with new routes and matched combat trials. Each arena opens paused. Choose **1×** to watch the movement and contact in real time, or **4×** to finish a route. **Overlook** reads the terrain and formation. **Close inspection** follows the selected warrior.

## Playable arenas

| Arena | Try this |
| --- | --- |
| [Hamlet Yard](http://127.0.0.1:4173/?mode=command&arena=hamlet-yard&renderer=webgl) | Take the open detour or move the same six warriors through the 2.8 m gate. |
| [Crossroads Inn](http://127.0.0.1:4173/?mode=command&arena=crossroads-inn&renderer=webgl) | Follow the main road or work through both openings in the screened stable yard. |
| [Knight’s Tower](http://127.0.0.1:4173/?mode=command&arena=knights-tower-rank&renderer=webgl) | Select the six-warrior rank. Use ordinary **Issue move** orders for the courtyard, room, fighting deck and return. |
| [Guarded Tower Staging](http://127.0.0.1:4173/?mode=command&arena=knights-tower-rank&tower-guards=guarded&renderer=webgl) | Under **Deck guards**, choose **Guarded staging**. Compare the direct blocked stair with the south deck stop and return. |
| [Guarded Tower Recovery](http://127.0.0.1:4173/?mode=command&arena=knights-tower-rank&tower-guards=recovery&renderer=webgl) | After the direct descent stalls, use an ordinary Move to the raised platform at X −1.75, Z −1.50. Wait for the company to reform, then retry the courtyard. |
| [Causeway and Ford](http://127.0.0.1:4173/?mode=command&arena=bridge-and-ford&renderer=webgl) | Compare a dry timber causeway and the adjacent shallow ford with the same two warriors. |
| [Raised Bridge](http://127.0.0.1:4173/?mode=command&arena=raised-bridge&renderer=webgl) | Cross over the raised deck using one ramp per move, or wade through the ford. The paired trial uses one warrior. |
| [Raised Bridge rank waypoints](http://127.0.0.1:4173/?mode=command&arena=raised-bridge-rank-waypoints&renderer=webgl) | Plan a standard Move to X −6, Z 14, then X −6, Z −14. All six cross, reform on the north bank and return. |
| [Marsh Basin](http://127.0.0.1:4173/?mode=command&arena=marsh-basin&renderer=webgl) | Compare the screened dry ridge and the slower exposed mud route. |
| [Abandoned Village](http://127.0.0.1:4173/?mode=command&arena=abandoned-village&renderer=webgl) | Take the direct lane or slip through two wall breaks on a route screened by ruins. |
| [Old Cemetery](http://127.0.0.1:4173/?mode=command&arena=old-cemetery&renderer=webgl) | Enter one gate, then pass behind the chapel or move down the shorter grave aisle. |
| [Inhabited Village](http://127.0.0.1:4173/?mode=command&arena=inhabited-village&renderer=webgl) | Take the six-warrior rank through the broad south gate or file through the screened west entrance to the same market square. |
| [Passenger Ferry](http://127.0.0.1:4173/?mode=command&arena=ferry&renderer=webgl) | Board, cross and disembark from the shared rail. An occupied landing lets you cancel and retry. |
| [Riverbank Port](http://127.0.0.1:4173/?mode=command&arena=riverbank-port&renderer=webgl) | Select the ferry crew to load and unload the 96 kg crate from the shared rail. Use **Cross to other landing** in the ferry panel. |
| [Riverbank Port occupied landing](http://127.0.0.1:4173/?mode=command&arena=riverbank-port&ferry-layout=occupied&renderer=webgl) | Try **Unload cargo** while the landing is occupied, then clear the slot and retry. |
| [Reed Shoal cargo route](http://127.0.0.1:4173/?mode=command&arena=ferry-route&renderer=webgl) | Load the crate, choose **Cross to other landing** and watch the ferry follow the marked channel before unloading. |
| [Ferry cargo shuttle](http://127.0.0.1:4173/?mode=command&arena=ferry-cargo&renderer=webgl) | Select the crew to reveal its **Load cargo** or **Unload cargo** command. The action follows the observed crate and crew state. |
| [Firelight at Timber Gate](http://127.0.0.1:4173/?mode=command&arena=fire-lighting&light=night&renderer=webgl) | Compare daylight, dusk and moonlight with the same two observed fires. Run the clock to see the smaller fire lose its flame, followed by smoke clearing and the gate collapsing. |

The battlefield rail carries common commands such as **Move** and unit actions when the full selection supports them. For the village, marsh, cemetery and settlement routes, use the standard destination fields and **Issue move**. To add stops, choose **Plan waypoints**, add each stop, then choose **Issue route**. A route heading can be set for eligible ground moves.

For the ferry cargo drills, select the crew that owns the visible cargo transfer. **Load cargo** and **Unload cargo** appear in the shared rail for that crew. The cargo panel reports when the receiving slot is occupied. A pending transfer disables conflicting crossing and disembark orders until it resolves.

## Combat comparisons

- [Bow Commitment](http://127.0.0.1:4173/?mode=command&arena=combined-skirmish&size=24&spectate=1&seed=13116&bow-commitment=1&renderer=webgl) compares a short delay to routine CPU Rally when a viable draw is already under way. Use **CPU archer orders** to compare the same seed. The option remains specific to the configured skirmish.
- [Wound Timing](http://127.0.0.1:4173/?mode=command&arena=wound-timing&timing=delayed&renderer=webgl) compares one torso cut after two earlier bruises. The delayed case shows the blood mark before incapacity. The paired arrow puncture is separately reproduced in the headless qualification.
- [Shield Grip](http://127.0.0.1:4173/?mode=command&arena=shield-grip&grip=injured&renderer=webgl) shows how a wounded arm can lose the brace while keeping the shield in hand. Compare the three **Shield arm** choices and inspect the same defender.

## Roster checks

- [Green Pike on foot](http://127.0.0.1:4173/?mode=command&arena=skirmish&warriorArt=spearman&renderer=webgl) opens the Reed spearman preview. Switch between **Close inspection** and **Overlook**. Select different Reed wall spearmen to compare their hair and beard shades.
- [Mounted Horses](http://127.0.0.1:4173/?mode=command&arena=mounted-horses&mounted-layout=open&renderer=webgl) starts with the Reed rider on foot. Choose **Mount horse**, run at **1×** until seated, then pause and inspect the same rider.
- [Draft Transport](http://127.0.0.1:4173/?mode=command&arena=draft-transport&draft-profile=cart-v1&draft-load=empty&draft-layout=lane&renderer=webgl) shows the cart driver. Choose **Harness horse** and run until the hitch finishes, then pause and choose the horse under **Inspect animal** to see the seated driver.

The release archives contain the static site. When serving the archive at a different address, keep the query after `?` in each playtest link. The [installation and controls note](m4-sandbox-preview.md) describes the command preview and local archive launch.

## Published build checks

The web and evidence archives downloaded from GitHub matched `SHA256SUMS`. The unpacked game matched every file in the 139-entry production manifest. The downloaded build served the six fitted horse, dromedary and dog body assets with their expected hashes, and the battle remained paused while each animal was inspected. [World and Combat Playtest prerelease](https://github.com/liveweird/shieldwall/releases/tag/world-combat-playtest-2027-01-01)

- Both crossings reached X 0, Z 11. Ridge and Fence opened the wounded setup and its seven-member gap setup through the normal selector. The order tools accepted and executed an attack between two ground stops.
- The downloaded build passed four archery and Winter Meadow browser cases. Three additional winter runs held snowfall at the paused battle tick while reduced effects preserved fog and snow cover.
- Native Chrome loaded 640 scenes per renderer across the same 20 arena and role setups. All 1,280 simulation Workers retired. At most one was active at any time, and the runs recorded no page or HTTP errors.
- In a separate daylight Meadow check, 30 battles per renderer reached the same mutual-break observation at tick 2,371. All 66 tracked Workers retired, including the restarts.

The local reports and captures are under `test-results/overnight-2027-01-01/playtest-package/`. The `post-release-qualification.md` record identifies each log and capture group.
