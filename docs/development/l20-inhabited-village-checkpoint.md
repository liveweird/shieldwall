# L20h Inhabited Village

Open [Inhabited Village locally](http://127.0.0.1:4173/?mode=command&arena=inhabited-village). Select Reed's six-warrior wall and use the shared **Move** controls. For the south gate, enter X 0, Z 2, set **Arrival heading (degrees)** to 0 and choose **Issue move**. For the west chapel lane, use **Plan waypoints** to add (−21, −20), (−21, −4), (0, −4), and (0, 2) in X/Z order, set **Arrival heading (degrees)** to 0 at each stop, then choose **Issue route** to start the planned Move. The other troops initially hold, so the two approaches can be compared in the same 24-warrior settlement.

## Settlement layout

The 48 × 48 m terrain contains a 36 × 28 m palisade, a closed chapel, two homes, a storehouse, a barn, two working well sites with closed plank covers, fenced plots and a solid market counter. The terrain follows the proportions of the [committed assembly studies](../design/reference/environment/README.md). The south entrance was widened to 6.4 m, and the 3.4 m west entrance takes the line behind the chapel. Both openings remain clear through the full rendered height. Pale paths connect the gates and plots to the paved market square.

All 20 authored obstacles fit the existing observation limit and use the same measured collision and visual bounds. Four dressed homes and utility buildings share a 2,600-triangle visible batch with separate pickable boxes. The six closed palisade meshes total 3,880 triangles. The chapel blocks movement, standing eye rays and arrows where expected. Both low wells, the counter and plot fences stop feet and low arrows while standing sight clears. A downward arrow struck the chapel roof at Y 4.5 m.

## Matched entry

| Route | How Reed crosses | Arrival | Midway exposure to Hill |
| --- | --- | ---: | ---: |
| South gate | All six cross at tick 122 over a 3.75 m spread | 433 | 19 of 19 sampled ticks visible |
| West chapel lane | Six cross at ticks 759, 774, 789, 804, 820 and 835 | 1,312 | 0 of 98 sampled ticks visible |

Both routes start with the same six warriors and end with the same north-facing six-file formation in the square. The west lane carries the rank sideways past the gate one warrior at a time. Both paths use the normal fixed-tick movement and cover rules. The two browser cases check the observed gate passage, the final rank, the shared destination and restart. Captures include the village overlook and both gates, with a higher view at the west gate to keep the roof clear of the line.

Both CLI traces replay byte for byte. The original Cliff Hamlet climb trace matches its pre-village baseline. Local evidence is in `test-results/l25-village-hillside-waypoints/` and `test-results/overnight-2027-01-01/inhabited-village/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --inhabited-village west < /dev/null > inhabited-village.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < inhabited-village.json > inhabited-village-replayed.json
cmp inhabited-village.json inhabited-village-replayed.json
```
