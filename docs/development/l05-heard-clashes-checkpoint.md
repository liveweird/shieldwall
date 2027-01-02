# Listening Yard melee clashes

Open **Listening Yard** from the scenario menu and choose **Melee clashes** under **Listening drill**. Start in **Quiet ground** and press **1×**. The first pause shows a **Melee clash · South** report. The scout hears it from behind the storehouse and the opposing warrior stays hidden. The bearing is drawn from the listener's position when the report arrived. The report can be hidden and restored while paused.

Switch to **Heavy rain** and play through both pauses at the starting station. The same impacts produce no report there. Restart, play to the first pause and order the selected scout to X 0, Z 2. Play again to the second pause. The scout hears a clash before reaching the stopping point and stays behind the storehouse.

## Matched trials

All three Listening Yard cases use seed 56504. The first shield block resolves at tick 11 at about Z −6. The shield bearer faces north with the shield stowed, and the contact comes from the south. The storehouse sits between the contact and the scout. A stationary scout at Z 5 hears the quiet impact at tick 11. Rain at 32 mm/h masks the impacts at that station. When the scout moves at tick 12, the first rain report arrives at tick 63 and anchors at Z 2.194 m. The scout has reached Z 2 by the second pause at tick 89.

The faction hears the coarse sound class and facing sector. The report carries the receiving friendly warrior's snapshot and expires 150 ticks after observation. Visible and last-seen enemy contacts, rendered figures, shadows and possible mouse targets remain empty in the scout's view. The acoustic report supplies no new positional audio.

An ordinary Hill Hold order at tick 11 stops further strikes in the expiry trial. The first report persists through tick 160 and disappears at tick 161. Both warriors involved in the clash are excluded from hearing their own impact. The opt-in `l05-clashes-v1` ruleset accepts resolved shield blocks, shield deflections and weapon parries at the authoritative contact position. The live fixture exercises shield blocks, and focused event tests cover deflections and parries. Range for a clash uses three-dimensional distance from the listener’s ear to the contact. Footstep reports keep their existing planar range and their own cooldown.

## Reference coverage

Inspect the scout, open **Perception**, and choose **Reference melee clash** with **Warrior** or **Group**. The ground overlay estimates where selected conscious friendly listeners could hear a hypothetical contact **1.2 m above local ground**. Switch between this estimate, **Reference footsteps**, and **Sight** while paused. Compare the same starting station in **Quiet ground** and **Heavy rain**. The original **Footsteps** drill offers Sight and Reference footsteps.

The coverage uses the authoritative three-dimensional clash range and weather attenuation with faction-known terrain and obstacles. A low obstacle can screen a footstep while allowing the higher contact to carry. A contact high above a listener can also fall outside hearing range despite a short distance across the ground. The two-metre grid coarsens when necessary to stay within 1,024 samples. Group mode combines the conscious owned listeners’ coverage. The map shows hypothetical sources and is independent of reports, hidden actors, and the camera.

All 28 focused tests passed, including low cover, elevation, rain, sight changes, bounded grid work and independence from unrelated observations. The paused browser comparison switches all three modes without revealing a contact or creating a report, then confirms that an actual clash report remains after switching the estimate off. All four related Chromium cases passed. The three original Listening Yard exports and four clash exports matched their published controls and all seven replayed byte for byte. Verification logs and captures are under `test-results/l05-clash-coverage/`. CPU responses remain open under L05.

## Replay and regression checks

All four new exported traces replayed byte for byte across quiet listening, rain listening, rain approach and quiet expiry. Three old Listening Yard traces matched their original files byte for byte. Thirteen focused tests covered rule negotiation, privacy and the matched physical outcomes. Evidence is under `test-results/l05-heard-clashes/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --listening-clashes rain approach > clashes.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < clashes.json > clashes-replayed.json
cmp clashes.json clashes-replayed.json
```
