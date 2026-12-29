# L13j Last Arrow checkpoint

Open [Last Arrow](http://127.0.0.1:5173/?mode=command&arena=last-arrow) from Training grounds. Select the Reed bowman and choose **Shoot visible targets**. Once the final arrow is spent, the bowman completes recovery and switches to the carried sidearm. **Focus group** and **Close inspection** show the drawn blade. Use **Bowman sidearm** to replay the same drill with a sword and shield.

The Norse belt knife has a project-owned iron blade and wood grip in both Norse models. Its profile `norse-belt-knife-v1` is authored only for bow-equipped warriors under `l13-sidearm-v1`. Its 0.43 m length, 0.28 m blade, 0.34 m reach from the simulated hand, 0.31 kg mass, and base five-tick wind-up and nine-tick recovery are provisional game values. The straight back and tapering edge draw on Viking Age knife finds. [National Museum of Denmark knife catalogue](https://natmus.dk/fileadmin/user_upload/Editor/documents/Katalog_8.pdf#page=7).

| Trial station | Belt knife | Sword control |
| --- | --- | --- |
| Last arrow | Released tick 91, blocked by the target's shield at tick 94 | Same |
| Switch | Recovery ends and switch starts tick 121, blade ready tick 151 | Same |
| Outer mark, X 0 / Z 3.9 | Target beyond acquisition reach | First shield contact tick 309 |
| Inner mark, X 0 / Z 4.28 | First shield contact tick 397 | First shield contact tick 399 |

The marked positions are 1.10 m and 0.72 m from the opposing warrior's center. **Engage nearby** holds the bowman's position and uses normal melee acquisition and geometry. The knife uses the thrust clip and the shared terminal contact probe. When the opposing shield faces away, the knife can land a puncture through the ordinary wound lifecycle. Standard bowmen carry the existing sword and shield.

`--last-arrow knife` and `--last-arrow sword` record the matched drills. Both replay byte-for-byte, as do the archived ranged, ranged-skirmish, and four Weapon Loss runs from `a12fd86`. The two new tape SHA-256 values are `86fdef6a454f236b9d841187ae9646a9f2ab4e4225ff6bf295a0bc40f95e6a1e` and `be8783b714c8a12f4df6b115f852249a0ad8d254b68ecfc21c76b51d5e94e482`. The Chromium test checks that the actual skinned knife disappears while the bow is in hand and reappears after the switch at both detail levels. The asset validator measures the blade and the complete weapon and checks the shared skin.
