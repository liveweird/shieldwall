# Cliff Hamlet Hillside

Cliff Hamlet Hillside places the existing cottages and working yard at the foot of a grassy hill. The tower sits on an 8.6 m summit pad, with a courtyard for the arriving six-warrior rank. A fixed Hill sentry watches the slope. The exercise holds the other side in place so the same Reed line can try each route against the same sight conditions.

Open **Hillside route coordinates**. Choose **Plan waypoints** and add the switchback or screened route stops in order. Leave **Arrival heading (degrees)** empty until the courtyard, then enter 0 and add the last stop. Choose **Issue route** and start the clock. Restart between runs. **Overlook** shows the shape of the climb and the courtyard. **Close inspection** shows the footing and road edge. [Local production preview](http://127.0.0.1:4173/?mode=command&arena=cliff-hamlet-hillside&renderer=webgl)

## Routes and cover

The west track bends back across the slope as it climbs. The east track reaches the same courtyard more directly, with woodland between the line and the sentry. The tracks follow the observed heightfield and its surface cells. The tower, cottages, yard and well use the same measured collision and visual footprints as the earlier hamlet pieces. The hill has rounded shoulders and paths distinct from the original Cliff Hamlet ascent.

Both routes start at X 0 m, Z −20 m and finish at X 0 m, Z 10 m, with all six warriors in one rank facing north. Woodland provides the measured sight screening on the eastern route. The existing Cliff Hamlet campaign and the original Cliff Hamlet and Hamlet Yard drills keep their own setups.

## Matched trials

Seed `130432` uses one Move order per approach. Route lengths and grades below come from the authored waypoint segments. The sight column counts individual warriors visible to Hill at each tick while their elevation is between 3 and 6.6 m.

| Approach | Length | Steepest waypoint leg, mean grade | Arrival tick | Visible to Hill during mid-ascent |
| --- | ---: | ---: | ---: | ---: |
| West switchback | 59.79 m | 25.0% | 1,453 | 1,829 of 2,777 warrior samples |
| East screened climb | 39.74 m | 42.2% | 1,087 | 699 of 1,837 warrior samples |

All six warriors crossed the middle of the hill on their intended side and held a 3.75 m rank span. Both routes used legal terrain sweeps and reached the six starting offsets at Y 8.6 m. In the dry trial, the eastern route left about 82% stamina per warrior and the western route left about 76%. Both permitted a full rank. In a separate sight check, the sentry at X 0 m, Z 16.5 m could see a standing warrior at X 7 m, Z 0.5 m after the woodland cells were cleared. The terrain and structures stayed fixed for that comparison.

## Replay

Export and replay both routes from the repository root.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --cliff-hamlet-hillside switchback > switchback.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --cliff-hamlet-hillside screened > screened.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < switchback.json > switchback-replayed.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < screened.json > screened-replayed.json
cmp switchback.json switchback-replayed.json
cmp screened.json screened-replayed.json
```
