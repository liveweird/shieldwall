# L10 Raised Deck checkpoint

Open [Raised Deck](http://127.0.0.1:5173/?mode=command&arena=raised-deck). Send the ground walker and stair walker to X 0, Z 0. Choose **Ground** for the first order and **Raised platform** for the second. Right-click a deck point to select its level and coordinates. The destination marker, preview, and close camera follow the selected height.

| Walker | Destination | Arrival tick |
| --- | --- | ---: |
| Ground walker | X 0, Y 0, Z 0 | 168 |
| Stair walker | X 0, Y 3, Z 0 | 230 |

The stair walker entered the stair at tick 48 and reached deck support at 174. The two completed positions have identical X and Z. At equal ticks, 1× and 4× produced identical movement, pause, support and contact samples. The Hill observer retained the climber's last visible position from tick 120 and could still see the ground walker at tick 750. The floor blocked a real rising projectile at its 2.75 m underside and cleared the matched shot above it. The drill supports movement and holding.

The regression suite covers invalid terrain and surfaces, a blocked stair approach, a mid-stair hold and resume with opposing traffic, equipment and wound readiness, accepted 3D exertion, and observed floors. The browser cases exercise real worker orders, the two heights, pointer picking and restart. The exact Raised Deck, Winter Meadow, Shallow Crossing and Reed March opening replays matched byte for byte. Evidence is under `test-results/l10-proof/`.

The [overlapping surfaces design](../design/overlapping-surfaces.md) records the current bounds. Formations on overlapping supports, general tower interiors, and playable combat on different levels remain in L10.
