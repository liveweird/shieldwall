# Shieldwall

A historical real-time tactics sandbox under development. The project includes playable 12v12 and 40v40 skirmishes against a CPU commander, a ranged drill and mixed bow/melee skirmish, morale and shieldwall drills, a melee duel, a 12v12 equipment and condition sandbox, the authoritative command engine, movement drills and earlier rendering and physics feasibility experiments.

## Run locally with containers

Prerequisite: an already-installed Docker-compatible container runtime with Compose. The project's packages, compiler, test runner and dev server execute inside containers.

```sh
docker compose up --build dev
```

Open the [main menu](http://localhost:5173) to play, set up, or spectate a battle. In battle, **Scenarios** opens the full list of skirmishes and drills.

Open the [scenario builder](http://localhost:5173/?mode=setup) to set up a custom skirmish against the Hill CPU. Select the arena, weather, both rosters, seed and battle duration, then play, restart or exchange setups as local JSON files. See the [scenario builder checkpoint](docs/development/m4-sandbox-checkpoint.md) for a sample Moonlit Ford setup.

Open the [archery drill](http://localhost:5173/?mode=command&arena=ranged) to switch from sidearm and shield to a two-handed bow, draw and shoot finite arrows. The [mixed bow/melee battle](http://localhost:5173/?mode=command&arena=ranged-skirmish) lets both factions use the same ranged rules. Select Reed reserve and issue **Shoot visible targets**, then inspect an archer to see its actual ammunition and weapon phase. Arrows already released travel through physical space even if their shooter changes orders.

The [sight drill](http://localhost:5173/?mode=command&arena=perception) starts with archers hidden from Hill's line by a tall screen. Move the archers around cover to X 13, Z 6 and form facing 180°. Visible contacts appear from the warriors' sightlines. Turn away to examine last-seen markers and their observation ticks. The [fog skirmish](http://localhost:5173/?mode=command&arena=perception-skirmish) uses the same perception rules for both factions, including the CPU.

Play [Reedwater Ford](http://localhost:5173/?mode=command&arena=ford) for a CPU skirmish with a shallow crossing, deeper channels, muddy ground, slopes and woodland. Preview Reed wall's move to X −8, Z −11 to see the detour through the ford. Inspect a warrior for its footing, elevation and water depth. In [Ridge and Grove](http://localhost:5173/?mode=command&arena=terrain-sight), move the scouts around real elevation and foliage to uncover the hidden groups. See the [terrain checkpoint](docs/development/m3-terrain-checkpoint.md) for drill steps and measurements.

Play [Ridge and Fence](http://localhost:5173/?mode=command&arena=ridge-fence) to compare an intact shieldwall, a wounded line and a gap in the front rank. Hold the ridge with Reed wall and shoot from behind a low timber fence with Reed reserve. [Drill and exact replay instructions](docs/development/m4-ridge-fence-checkpoint.md).

Play [Flanking Trial](http://localhost:5173/?mode=command&arena=flanking-trial) to compare an open advance with an approach past a tree and around a building corner. Choose an approach and order Reed wall to its first waypoint. Both openings use the same 12-versus-12 roster and seed. [Drill, comparison and replay instructions](docs/development/m4-flanking-trial-checkpoint.md).

Play [Cover Route Trial](http://localhost:5173/?mode=command&arena=cover-route) to watch the Hill CPU approach the same position with Reed archers visible, hidden or absent. [Comparison and replay instructions](docs/development/m4-cover-route-checkpoint.md).

Watch a rain front hide and reveal a stationary line in the [weather meadow](http://localhost:5173/?mode=command&arena=weather). Use the weather setting to compare daylight and moonlight with the same roster, or play the [weather ford](http://localhost:5173/?mode=command&arena=weather-ford) against the CPU. The [weather checkpoint](docs/development/m3-weather-checkpoint.md) lists the controls and recordings.

Play [Ember Meadow](http://localhost:5173/?mode=command&arena=fire) to see how spreading fire, smoke and heat affect your line. The fire conditions selector reloads the drill in dry weather, in heavy rain or by moonlight. Inspect the archers for burns and morale, and use active pause to order them away from the timber heap. The [fire checkpoint](docs/development/m3-fire-checkpoint.md) records the comparison runs.

Open [Listening Yard](http://localhost:5173/?mode=command&arena=listening-yard) to hear a moving patrol through cover. Compare **Quiet ground** with **Heavy rain** at the starting position, then move toward X 0, Z 2 in rain. The report shows a bearing from the listener. [Listening Yard checkpoint](docs/development/l05-listening-yard-checkpoint.md)

In Listening Yard, choose **Reference footsteps** and **Warrior** or **Group** to estimate where the selected listeners could hear a reference step. Compare the violet coverage in quiet and rain while paused. Actual reports retain their amber direction markers and separate visibility control. [Reference-footstep checkpoint](docs/development/l05-reference-footsteps-checkpoint.md)

Play [Timber Gate](http://localhost:5173/?mode=command&arena=structures) to compare a detour around intact cover with a crossing through an observed breach. The wet variant keeps the gate standing. The [Timber Gate checkpoint](docs/development/m3-structures-checkpoint.md) describes the route, controls and recordings.

Open the [12v12 skirmish](http://localhost:5173/?mode=command&arena=skirmish) or the [40v40 skirmish](http://localhost:5173/?mode=command&arena=skirmish&size=40) to play Reed against the Hill CPU commander. Orders use the existing group, movement, formation, engagement, withdrawal and rally controls. The battle begins paused. Keep your force combat-ready while breaking the opponent, or incapacitate the opposing force before the four-minute battle limit. The result stops the game clock; you can inspect the battlefield and restart the seeded battle.

Choose **CPU vs CPU** to watch the [12v12 battle](http://localhost:5173/?mode=command&arena=skirmish&spectate=1) or [40v40 battle](http://localhost:5173/?mode=command&arena=skirmish&spectate=1&size=40). Both armies are visible and their CPU commanders issue all orders. Press Space or choose a speed to start. Switch between Reed and Hill to inspect each side's groups and current orders while using the usual camera controls. Restart repeats the seeded match.

Open the [morale drill](http://localhost:5173/?mode=command&arena=morale) to inspect experienced leaders and individual morale. Withdraw the Reed line towards X 0, Z 6.5 and issue **Rally group** once safe. Observe routing warriors leaving and returning to the movement roster while ownership and condition remain persistent.

Open the [shieldwall drill](http://localhost:5173/?mode=command&arena=shieldwall). Engage the opposing line, form the reserve using the Shieldwall preset, and withdraw using the destination fields and **Withdraw facing held**. The withdrawal holds each warrior’s bearing at half pace. The combat log, braced-shield count and close camera make individual protection and impact results visible.

Open the [melee duel](http://localhost:5173/?mode=command&arena=duel), select the Reed warrior, choose **Close inspection**, issue **Engage nearby**, and resume. The Hill warrior starts with an engagement order. Watch the combat log, individual readiness and wounds as strikes resolve. Pause or accelerate the duel and use **Restart duel** for a fresh seeded fight.

Open the [condition training sandbox](http://localhost:5173/?mode=command). The first M2 ruleset includes mixed spear, sword and axe loadouts, shields, individual stamina and persistent localized wounds. Select a group or inspect one of its members to see readiness. The Reed reserve starts partially fatigued with two authored injuries. Move the reserve and then hold to compare recovery and continued impairment. Select a friendly warrior in the scene or a group in the roster. Right-click the ground to move the selected group, or enter destination coordinates. Drag with the left mouse button to orbit, drag with the right to pan, and scroll to zoom. Overlook, Focus group and Close inspection set camera views. Space toggles pause. The clock supports 1×/2×/4× rates and orders issued during pause execute on the next advancing tick. Groups travel at an engine-controlled speed, avoid the wall and report movement status. This training arena uses all-visible enemy contacts while perception is under development. The [hidden-contact fixture](http://localhost:5173/?mode=command&vision=hidden) demonstrates the observation boundary.

Open the [chokepoint training arena](http://localhost:5173/?mode=command&arena=chokepoint) and order the Reed line to X −7, Z −6 to exercise formation compression, passage and reformation. Start at 4× to shorten the wait. The group HUD shows the formation phase during movement.

Open the [traffic training arena](http://localhost:5173/?mode=command&arena=traffic). While paused, move Reed line to X −7, Z −9 and Reed reserve to X −7, Z 8. Resume at 4× to see controlled friendly yielding and the two formations exchange sides through the gate.

The [Stone Gates drill](http://localhost:5173/?mode=command&arena=terrain-traffic) queues four formations through two offset gates on uneven ground. The [traffic checkpoint](docs/development/m3-terrain-traffic-checkpoint.md) lists the four destinations and the deterministic replay.

Open [Cliff Hamlet](http://localhost:5173/?mode=command&arena=cliff-hamlet) to assault a hilltop tower above four cottages. While paused, select Reed wall, enter X 0, Z 10, and choose **Issue move**. Resume and use **Overlook** to follow the column or inspect a warrior up close. The Hill CPU defends the upper ground. [Cliff Hamlet checkpoint](docs/development/m4-cliff-hamlet-checkpoint.md).

Open [Cliff Hamlet Hillside](http://localhost:5173/?mode=command&arena=cliff-hamlet-hillside) to take the same six-warrior rank up a gentle switchback or a steeper climb screened by trees. Use **Plan waypoints** to follow either route to the hilltop courtyard. [Hillside checkpoint](docs/development/l20a-cliff-hamlet-hillside-checkpoint.md)

Play [Knight’s Tower rank](http://localhost:5173/?mode=command&arena=knights-tower-rank) to take six warriors through the courtyard and tower room, up the fighting stair, and back down. Use **Issue move** with the appropriate level at each stop. [Destination coordinates and verification](docs/development/l20-knights-tower-rank-checkpoint.md)

Open [Frankish Estate](http://localhost:5173/?mode=command&arena=frankish-estate) for a 12v12 Carolingian farmstead skirmish. Reed wall can move up the west track to X −6, Z 3. Reed reserve can go around the barn to X 19, Z −6. Use **Close inspection** on the retinue leader to see the Carolingian sword and round shield. [Frankish Estate design](docs/design/frankish-estate.md)

Open [Frankish Estate Archers](http://localhost:5173/?mode=command&arena=frankish-archers) for the same estate with three foot archers per retinue. Select Reed archers to issue **Shoot visible targets** or inspect a warrior's twelve-arrow quiver. Use **Hill CPU doctrine** to restart with shared CPU behavior or bow support. Pass `--frankish-archers shared` or `--frankish-archers bow-support` to the headless runner with an optional seed. [Frankish Estate Archers design](docs/design/frankish-estate.md#frankish-estate-archers)

In the [Sight Drill](http://localhost:5173/?mode=command&arena=perception), choose **Warrior** or **Group** under **Estimated sight** to see sampled coverage using known terrain and observed effects. The overlay is available while paused. [Estimated sight checkpoint](docs/development/l05-estimated-sight-checkpoint.md)

Open [Barricade Trial](http://localhost:5173/?mode=command&arena=barricade-trial) to compare an open approach with a solid timber obstacle. Switch **Approach layout** to restart with the same deployment, then preview and issue the prefilled move to see the detour. [Barricade Trial checkpoint](docs/development/m4-barricade-trial-checkpoint.md).

Open the [Free Animals drill](http://localhost:5173/?mode=command&arena=free-animals) to watch a horse cross behind a screen and a dog use the narrower paddock gate. Move the Reed observer to change what the faction can see. Use **Inspect animal** for a close view of a visible animal. The [fire exercise](http://localhost:5173/?mode=command&arena=free-animals&animal-drill=hazard) demonstrates fear, withdrawal and injury. [Animal design](docs/design/animals.md).

All training arenas support splitting and merging friendly groups. Open **Manage groups** under the order panel, select a subset of warriors and issue Split, or choose another friendly group and issue Merge. The affected groups hold once the next battle tick executes the order. The selected group's move destination is marked on the 3D terrain. Enter coordinates and choose **Preview route** to see a terrain-only estimate before issuing an order. Amber shows formation-width travel, cyan shows a single-file corridor, and an unreachable destination gets an explicit status. The estimate uses friendly observations and known static terrain.

Left-click a friendly warrior to select its group. With the selection cleared, drag a box to select several groups or **Shift–left-drag** to rotate the camera. **Esc** clears selection while existing orders continue.

With a group selected, left-click the ground to queue a stop or **Shift–left-drag** from the stop to set its facing. Click a marked stop again to remove it. In combat battles, click a visible enemy to queue an attack in route order. Right-click the ground for a quick move that replaces the route. **Plan waypoints** opens an editable draft. Use **Issue route** to submit the draft. Select remote groups individually to issue orders for voice or courier delivery.

Click the battlefield or tab to it, then hold **W/A/S/D** to pan or **Q/E** to orbit left and right. Open **Formation** to choose an on-foot group’s **Rows**, set its **Facing**, or select **Wedge**, then click **Form formation**. The order executes once battle time advances.

Open **Formation** to choose a line or column preset, set the number of files per rank and facing in degrees, then issue the formation order. Warriors physically reform around their current centroid. Facing 0° points along +Z and 90° along +X. The group shows its preferred formation and progress; subsequent movement retains the assigned formation where space permits.

Open the [3D rendering prototype](http://localhost:5173/?mode=prototype) to inspect 24, 80 and 200 animated figures, distance-dependent detail, camera presets, manual zoom/orbit/pan, animation playback and frame measurements. **Run benchmark** captures six comparable conditions at 24 and 200 combatants. The rendering demonstration and headless physics fixture are separate experiments.

Build and run the static production preview using the non-root Nginx container:

```sh
docker compose --profile preview up --build preview
```

Open the [production scenario builder](http://localhost:4173/?mode=setup). The production image serves the compiled assets. The [first sandbox release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox) includes a downloadable web archive, checksums and evidence. The [sandbox notes](docs/development/m4-sandbox-preview.md) cover play and replay.

## Character assets

The repository tracks the fitted warrior GLBs at both camera distances. Use the [role importers](public/assets/README.md) to update an inspection model from its source sculpt. Regenerate the formation variants and validate the pairs inside containers.

```sh
docker compose run --build --rm assets pnpm assets:generate
docker compose run --build --rm tools pnpm assets:validate
```

[Graphics and model handoff](docs/development/graphics-asset-guide.md) · [Asset provenance and loader contract](public/assets/README.md). See the [Norse kit and arena checkpoint](docs/development/m4-assets-checkpoint.md) for field and close-inspection captures.

## Verification

Run the same formatting, lint, dependency, generated contract, asset, type, headless test and production build checks used by GitHub Actions:

```sh
docker compose run --build --rm tools pnpm verify
```

Run the automated browser smoke test inside the pinned Playwright image:

```sh
docker compose run --build --rm browser pnpm test:browser
```

Both jobs run on changes targeting `master`. Local failures are reported in the container output. CI retains browser failure screenshots and traces as artifacts for seven days.

Apply the project formatter in a one-shot container with the checkout mounted for editing:

```sh
docker compose --profile format run --build --rm format
```

## Headless command engine

Run the built-in scenario and replay the resulting trace:

```sh
docker compose run --build --rm -T tools \
  pnpm exec tsx packages/simulation/src/headless.ts < /dev/null > battle-trace.json
docker compose run --rm -T tools \
  pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
```

For a 600-tick scenario with formation travel around a wall, add `--tactical` to the headless command in place of the standard input redirection. Use `--chokepoint` for the adaptive movement training arena, `--regroup` for a sequence of split, move, merge and stale-group cancellation commands, or `--formation` for column formation, crossing the gate, line reformation and facing/width changes. Use `--spatial` for the same formation exercise with Rapier-backed movement, `--traffic` for the two-formation exchange drill, `--condition` for the movement and condition exercise, `--duel` for the melee fixture, `--shieldwall` for engagement, formation and withdrawal, `--morale` for routing and rally, `--skirmish` for a 12v12 match, `--skirmish-large` for a 40v40 match, `--ranged` for the archery drill, `--ranged-skirmish` for the mixed CPU battle, `--perception` for the directional sight drill, `--perception-skirmish` for the fog skirmish, `--ford` for the terrain CPU battle, `--terrain-sight` for the ridge and woodland drill, `--terrain-traffic` for the two-gate exchange, `--weather` for the rain front, and `--weather-ford` for a full weather skirmish. Replay any of these traces with the same `--replay` command.

Use `--cliff-hamlet` to record the six-warrior climb from the hamlet to the tower courtyard with the Hill defenders held in position. Use `--cliff-hamlet-skirmish` to record the same opening against the Hill CPU through the battle outcome.

Use `--free-animals` and `--free-animals-hazard` to record the neutral animal drills and their diagnostic terminal states. Run `docker compose run --build --rm -T tools pnpm exec tsx scripts/qualification/freeAnimals.ts` for fixed-tick and observation timings at 24, 80 and 200 combined actors.

Open [Mounted approach](http://127.0.0.1:5173/?mode=command&arena=mounted-horses) in the local preview. Select the rider, issue **Mount horse**, and resume battle time to complete mounting. For the matched approach, enter the displayed destination, select **Charge**, then choose **Confirm charge destination**. Use **Dismount** to return to foot movement and **Approach layout** to switch lanes. Pass `--mounted open` or `--mounted barricaded` to the headless runner to replay either opening with scheduled orders.

Open [Draft transport](http://127.0.0.1:5173/?mode=command&arena=draft-transport) to harness and drive a cargo cart or carriage. Compare empty and loaded teams on the level lane, muddy grade and narrow gate, or observe attachment and cargo damage in the fire yard. The headless runner accepts `--draft [cart|carriage] [loaded|empty] [lane|grade|gate|fire]`.

Open [War dog trial](http://127.0.0.1:5173/?mode=command&arena=war-dogs) and select the handler's group to issue Follow, Hold, Release and Recall. Release lets the dog pursue opponents it can see. Recall calls it back to the handler and interrupts its attack. For the matched headless trials, pass `--war-dogs [open|screened]`.

Open [M5 combined skirmish](http://127.0.0.1:5173/?mode=command&arena=combined-skirmish) for a mixed battle against Hill's CPU. Reed fields a rider, a loaded cart and a dog handler alongside infantry and bowmen. Hill fields a carriage and its own rider and handler. The population selector offers 24, 80 and 200 actors. [Controls and qualification](docs/development/m5-combined-skirmish-checkpoint.md).

Use `--fire`, `--fire-wet` and `--fire-night` to record the Ember Meadow drills. Pass `fire-200` to the terrain benchmark to compare a daylight volley with and without active fire.

Use `--structures` and `--structures-wet` to record the Timber Gate comparisons. Pass `structures-200` to the terrain benchmark to measure the collapse during a full-population volley.

Use `--mounted-ford foot` and `--mounted-ford mounted` to record matching approaches to the north bank. Open `/?mode=command&arena=mounted-ford` in the preview to compare the routes interactively.

Choose **River current** in the Mounted Ford drill to compare the same crossing in still, moderate or strong flow. Append `moderate` or `strong` to either headless command for the corresponding trace. Pass `current-200` to the terrain benchmark to compare a 200-warrior march in still and flowing water.

Open the [Ferry drill](http://127.0.0.1:5173/?mode=command&arena=ferry). Move `reed-ferry-crew` to X 0, Z 8 on the south bank. Board, cross to the other landing and disembark. In the **Occupied** layout, move `reed-landing-guard` to X 6, Z −11 to clear the shore for the waiting passengers. Pass `--ferry clear` or `--ferry occupied` to the headless runner to record the full round trip. [Ferry checkpoint](docs/development/l02-ferry-checkpoint.md).

Play the [Ferry Cargo drill](http://127.0.0.1:5173/?mode=command&arena=ferry-cargo) to deliver a 96 kg crate with the two-person crew. Board at the south landing, load the crate, cross, unload and disembark. The **Occupied** variant blocks the crate's receiving slot until the guard moves. Pass `--ferry-cargo clear` or `--ferry-cargo occupied` to record the delivery. [Cargo checkpoint](docs/development/l02-ferry-cargo-checkpoint.md).

Play [Reed Shoal](http://127.0.0.1:5173/?mode=command&arena=ferry-route) to follow the marked east channel around shallow water. Stage at X 0, Z 15, board and load. Cross, unload on the far bank, then reload and return. Pass `--ferry-route` to record both loaded crossings. [Reed Shoal checkpoint](docs/development/l02-ferry-route-checkpoint.md).

Play [Quay Fire](http://127.0.0.1:5173/?mode=command&arena=ferry-fire&ferry-layout=occupied) to evacuate a moored ferry after its damaged hull gives way. Stage at X 0, Z 8, board and load the crate. Move the guard onto X −1.5, Z 8 before ignition to block the receiving shore. Move the guard to X −6, Z 11 to let the crew leave the wreck. Pass `--ferry-fire clear` or `--ferry-fire occupied` to record the drill. [Quay Fire checkpoint](docs/development/l02-ferry-fire-checkpoint.md).

Play [Midchannel Rescue](http://127.0.0.1:5173/?mode=command&arena=ferry-rescue). Stage the shuttle crew at X 0, Z 8, then board, load the crate and cross. Stage the relief operator at X 4.5, Z 8, board the relief ferry and approach the disabled shuttle. Select the stranded crew to transfer, send the operator back to the relief landing, and disembark the rescued crew. In **Occupied landing**, move the guard to X 4, Z 8 to hold the landing and back to X 9, Z 11 to clear it. Pass `--ferry-rescue disabled`, `--ferry-rescue intact` or `--ferry-rescue occupied` to record the drills. [Underway rescue design](docs/design/ferry-underway-loss.md).

Play [Contested Crossing](http://127.0.0.1:5173/?mode=command&arena=ferry-contested) to reinforce the north bank against Hill's infantry. Stage the shuttle at X 0, Z 8, then board, load and cross. The relief operator boards from X 4.5, Z −8 and brings the stranded crew back to the north bank. Choose **Intact crossing** for the direct crossing. Pass `--ferry-contested disabled` or `--ferry-contested intact` to record the matched CPU transport runs. [Contested Crossing checkpoint](docs/development/l02-contested-crossing-checkpoint.md).

Open [Dromedary Yard](http://127.0.0.1:5173/?mode=command&arena=dromedary) and compare the narrow and wide openings as the animal follows the same waypoints. Move the observer to change what is visible around the enclosure. Pass `--dromedary narrow` or `--dromedary wide` to record the drill. [Dromedary Yard design](docs/design/dromedary.md)

Open [Nile Water Delivery](http://127.0.0.1:5173/?mode=command&arena=water-delivery) and start the clock to follow the handler and the water packs. Compare the loaded detour with the wide gate. In the occupied receiving yard, move the yard guard to clear the unloading bay. Record the matched runs with `--water-delivery narrow`, `--water-delivery wide` or `--water-delivery occupied`. [Delivery checkpoint](docs/development/l03-water-delivery-checkpoint.md)

Open [Voice Yard](http://127.0.0.1:5173/?mode=command&arena=voice-yard) and order the line to X 4, Z −6. It holds position while the commander speaks. In **Heavy rain**, move the commander to X 0, Z 0 before retrying. Pass `--voice-yard clear attempt`, `--voice-yard rain approach` or `--voice-yard screen attempt` to record the drill. [Voice Yard checkpoint](docs/development/l06-voice-yard-checkpoint.md).

Open [Messenger Gate](http://127.0.0.1:5173/?mode=command&arena=messenger-gate). Try the line's move at X 4, Z −10 by voice, then choose **Courier** to send the runner across the gate. Try **Guarded gate** to see the gate guards intercept a message. Pass `--messenger-gate clear compare` or `--messenger-gate guarded courier` for the measured exercises. [Messenger Gate checkpoint](docs/development/l06-messenger-gate-checkpoint.md).

Open [Messenger Pursuit](http://127.0.0.1:5173/?mode=command&arena=messenger-pursuit) to send a courier after a moving line. Start the march by voice, then send the runner with a redirect. The line keeps its march order until handoff. Pass `--messenger-pursuit` for the matched fixed-tick exercise. [Courier design](docs/design/messenger-gate.md#moving-recipients).

Open [Messenger Return](http://127.0.0.1:5173/?mode=command&arena=messenger-lifecycle) to recall a dispatched runner or let the runner deliver and return. After the return, prepare a reassignment and hand over a fresh packet. Pass `--messenger-lifecycle return` or `--messenger-lifecycle recall` for the fixed-tick exercises. [Return and recall rules](docs/design/messenger-gate.md#return-and-recall).

Open [Messenger Regroup](http://127.0.0.1:5173/?mode=command&arena=messenger-regroup), select the line, choose **Courier**, and use **Manage groups** to merge the source group. The first stop leaves both groups unchanged. The merge takes effect at the second receipt. Pass `--messenger-regroup merge` or `--messenger-regroup split` for the fixed-tick exercises. [Regroup delivery rules](docs/design/messenger-gate.md#regroup-delivery).

Open [Messenger Succession](http://127.0.0.1:5173/?mode=command&arena=messenger-succession) and issue the courier assignment and commander approach while paused. Resume to see command pass and the courier return to the successor. Pass `--messenger-succession` for the fixed-tick exercise. [Succession checkpoint](docs/development/l06-messenger-succession-checkpoint.md).

Open [CPU Messenger](http://127.0.0.1:5173/?mode=command&arena=messenger-cpu), start the clock and compare the clear, rain and screened conditions. Pass `--messenger-cpu clear`, `--messenger-cpu rain` or `--messenger-cpu screen` for fixed-tick traces. [CPU Messenger checkpoint](docs/development/l06-cpu-messenger-checkpoint.md).

Open [Reed March](http://127.0.0.1:5173/?mode=campaign) for a two-battle campaign. The Meadow result sends you to Cliff Hamlet or Reedwater Ford. Return to the journal between battles to see the saved outcome and continue. [Reed March checkpoint](docs/development/l07-reed-march-checkpoint.md).

Open [Shallow Crossing](http://127.0.0.1:5173/?mode=command&arena=shallow-crossing) and send both friendly lines to the opposite banks. Compare **Narrow ford**, **Wide shallows**, and **Single lane**. Pass `--shallow-crossing narrow`, `--shallow-crossing wide`, or `--shallow-crossing single` to record the exchange. [Shallow Crossing checkpoint](docs/development/l08-shallow-crossing-checkpoint.md). [Single lane checkpoint](docs/development/l08-single-lane-checkpoint.md).

Open [Shifting Crossing](http://127.0.0.1:5173/?mode=command&arena=shifting-crossing) to send opposing friendly lines through a bend in the ford. Open [Shifting Traffic](http://127.0.0.1:5173/?mode=command&arena=shifting-traffic) to compare physical tail release, a same-direction convoy and an older opposing order. [Shifting Convoy checkpoint](docs/development/l08-shifting-convoy-checkpoint.md) · [Natural gate qualification](docs/development/l08-natural-gate-qualification.md).

Open [Winter Meadow](http://127.0.0.1:5173/?mode=command&arena=winter-meadow) and march the Reed line to X −4, Z −7. Compare **Dry meadow**, **Settled snow**, and **Falling snow**. The archer has a nearby target and a distant contact to check in snowfall. Pass `--winter-meadow dry`, `--winter-meadow snow`, or `--winter-meadow falling` for the matched exercises. [Winter Meadow checkpoint](docs/development/l09-winter-meadow-checkpoint.md).

Open [Raised Deck](http://127.0.0.1:5173/?mode=command&arena=raised-deck) and send both Reed walkers to X 0, Z 0. Choose **Ground** for one and **Raised platform** for the other. Pass `--raised-deck` to record the drill. [Raised Deck checkpoint](docs/development/l10-raised-deck-checkpoint.md).

Open [Watchtower](http://127.0.0.1:5173/?mode=command&arena=watchtower) to enter the north doorway and reach the fighting deck by the south stair. Use [Watchtower Companies](http://127.0.0.1:5173/?mode=command&arena=watchtower-companies) to try the same climb with a formation and defenders. Pass `--watchtower` or `--watchtower-companies` to record them. [Company checkpoint](docs/development/l10-watchtower-companies-checkpoint.md).

Open [Raised Deck Ramp](http://127.0.0.1:5173/?mode=command&arena=raised-deck-ramp) to pick the upper walkway and climb on continuous sloped support. [Ramp checkpoint](docs/development/l10-raised-deck-ramp-checkpoint.md).

Open [Clearance Trial](http://127.0.0.1:5173/?mode=command&arena=clearance-trial) and compare the spear, sword and axe groups with **Side posts** and **Axe lane open**. Pass `--clearance-trial open`, `--clearance-trial posts`, or `--clearance-trial gap` for the matched exercises. [Clearance Trial checkpoint](docs/development/l13-clearance-trial-checkpoint.md).

Open [Formation Contact](http://127.0.0.1:5173/?mode=command&arena=formation-contact) to compare individual steps with fixed places, or choose **Wounded flank** to inspect a front warrior and reserve exchanging places. [Formation Contact checkpoint](docs/development/l13a-formation-contact-checkpoint.md).

For directly controlled infantry, choose **Preserve formation** or **Engage at will** beside **Engage nearby**. Preserve keeps the warriors in their current positions. At will lets individuals step out of the ranks toward nearby opponents they perceive. **Hold position** stops the approach. [Combat formation design](docs/design/shieldwall.md#combat-formation-preference).

Open [Engagement Stances](http://127.0.0.1:5173/?mode=command&arena=engagement-stance) to compare Attack on sight, Attack when engaged and Remain passive under Hold or explicit orders. [Engagement Stances checkpoint](docs/development/l13b-engagement-stance-checkpoint.md).

Open [Guard Trial](http://127.0.0.1:5173/?mode=command&arena=guard-trial) to compare front, flank, rear and warned rear approaches. The guard inspection shows each warrior's facing and brace. [Guard Trial checkpoint](docs/development/l13c-local-guard-checkpoint.md).

Open [Last Arrow](http://127.0.0.1:5173/?mode=command&arena=last-arrow) to spend a bowman's final arrow and try his belt knife against the matched sword fallback. Pass `--last-arrow knife` or `--last-arrow sword` for the headless drill. [Last Arrow checkpoint](docs/development/l13j-last-arrow-checkpoint.md).

Open [Turning Yard](http://127.0.0.1:5173/?mode=command&arena=turning-yard) to try quarter and half turns in place and compare a wall stopped by a post. Pass `--turning-yard` for the matched orders and replay. [Turning Yard checkpoint](docs/development/l15-turning-yard-checkpoint.md).

Open [Melee Timing](http://127.0.0.1:5173/?mode=command&arena=melee-cadence) to compare varied and fixed strike timing in two matched shieldwalls. [Melee Timing checkpoint](docs/development/l17-melee-cadence-checkpoint.md).

The runner accepts a versioned `HeadlessRun` JSON document through standard input. See the [battle protocol](docs/architecture/battle-protocol.md) and [schema](packages/contracts/schema/battle-v1.schema.json) for the formats. When changing the schema, regenerate the checked-in types with a writable bind for the generated source directory:

```sh
docker compose run --build --rm -v "$PWD/packages/contracts/src:/workspace/packages/contracts/src" \
  tools pnpm contracts:generate
```

Measure complete skirmishes against the CPU using several fixed seeds and player strategies, and simultaneous arrow volleys and fixed-seed accuracy stations:

```sh
docker compose run --build --rm tools pnpm exec tsx packages/simulation/src/skirmishBenchmark.ts
docker compose run --build --rm tools pnpm exec tsx packages/simulation/src/rangedBenchmark.ts
```

Measure the authoritative 200-warrior movement engine, followed by the earlier physics prototypes for the broad formation and the preordered column:

```sh
docker compose run --build --rm tools pnpm exec tsx packages/simulation/src/spatialBenchmark.ts --condition
docker compose run --build --rm tools pnpm benchmark:physics
docker compose run --build --rm tools pnpm benchmark:physics --layout column
```

Stop the local dev server with `docker compose stop dev`.

The dev service mounts source files read-only, exposing port 5173 only on loopback. Package installation happens during the image build and no project packages need to be installed on the host.

## Planning and design

- [Development plan](tasks/plan.md)
- [Feature register](tasks/features.md)
- [Implementation backlog](tasks/todo.md)
- [CPU opponent design](docs/design/ai.md)
- [M0 feasibility evidence](docs/development/m0-feasibility.md)
- [ADR 001 — Browser stack](docs/development/adr-001-browser-stack.md)
- [Battle protocol and simulation clock](docs/architecture/battle-protocol.md)
- [M1 command engine checkpoint](docs/development/m1-command-checkpoint.md)
- [M1 tactical movement checkpoint](docs/development/m1-tactical-checkpoint.md)
- [M1 adaptive movement checkpoint](docs/development/m1-adaptive-movement-checkpoint.md)
- [M1 dynamic groups checkpoint](docs/development/m1-dynamic-groups-checkpoint.md)
- [M1 formation orders checkpoint](docs/development/m1-formation-orders-checkpoint.md)
- [M1 spatial movement and route preview checkpoint](docs/development/m1-spatial-checkpoint.md)
- [M1 crowd movement checkpoint](docs/development/m1-crowd-movement-checkpoint.md)
- [M2 equipment and condition checkpoint](docs/development/m2-condition-checkpoint.md)
- [Initial equipment and condition design](docs/design/equipment-and-condition.md)
- [Initial melee design](docs/design/melee.md)
- [M2 melee checkpoint](docs/development/m2-melee-checkpoint.md)
- [Shieldwall design](docs/design/shieldwall.md)
- [M2 shieldwall checkpoint](docs/development/m2-shieldwall-checkpoint.md)
- [Leadership and morale design](docs/design/leadership-morale.md)
- [M2 morale checkpoint](docs/development/m2-morale-checkpoint.md)
- [M2 AI skirmish checkpoint](docs/development/m2-ai-skirmish-checkpoint.md)
- [Ranged design](docs/design/ranged.md)
- [Perception design](docs/design/perception.md)
- [M3 ranged checkpoint](docs/development/m3-ranged-checkpoint.md)
- [M3 perception checkpoint](docs/development/m3-perception-checkpoint.md)
- [Terrain design](docs/design/terrain.md)
