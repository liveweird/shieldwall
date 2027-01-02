# Abandoned Village checkpoint

Abandoned Village pairs the exposed settlement lane with a sheltered route through a ruined yard. Standing walls still block movement and sight, while lower rubble hides the feet and leaves the upper body exposed. The southern and western breaks are real openings in the yard. Scrub reclaims the village edges, and remnants of a roofless house stand across the lane from the yard.

Select the Reed pair and use the shared **Move** controls. For the lane, enter X 0 m, Z 7 m, set **Arrival heading (degrees)** to 0 and choose **Issue move**. For the yard, choose **Plan waypoints**, then add (−6.3, −8), (−6.3, −1), (−10.7, −1), (−10.7, 4.7) and (0, 7) in X/Z order with the heading set to 0 at each stop. Choose **Issue route** to start the planned Move. Both routes bring the two-person line from X 0 m, Z −12 m to the same green. The yard runs through a 2.7 m southern opening and a 3 m western break. [Local production preview](http://127.0.0.1:4173/?mode=command&arena=abandoned-village&renderer=webgl).

| Route | Arrival tick | Battle seconds | Seen by Hill at the measured midpoint |
| ----- | -----------: | -------------: | ------------------------------------: |
| Open lane | 372 | 12.4 | 28 of 28 ticks |
| Ruined yard | 744 | 24.8 | 0 of 40 ticks |

Both warriors cleared both yard openings and finished at the same 0.85 m spacing. The sight window records whether the fixed Hill sentry could see either walker as they crossed the respective midpoint. A low arrow hit the south-east rubble. The matched higher arrow cleared that rubble and hit the taller wall on the west side. A shot through the actual gap cleared both.

The renderer gives the raised fragments and lower rubble visibly different stone courses. The materials and footprint limits agree with the shared cover geometry. The first comparison uses a fixed sentry and qualifies the routes and cover. A contested assault or a whole abandoned settlement can build on this layout.

## Verification

Chromium reached the green on the established arrival tick for both routes with ordinary Move, using an explicit heading on the direct move and on each yard waypoint. The development browser also showed all nine pickable obstacles. Evidence is under `test-results/l25-arrival-facing/`.

Fifteen focused and neighboring simulation checks passed for the new routes, clearance, sight and projectile cover. The integrated asset and route checks passed 11 tests. Both CLI traces replayed byte for byte. Both browser tests exercised the route controls and reached the green. The browser captured the site from above and the screened route inside the yard. Formatting, scoped lint, strict type checking, and the production build passed. Evidence is under `test-results/overnight-2027-01-01/abandoned-village/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --abandoned-village lane > lane.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --abandoned-village yard > ruined-yard.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < ruined-yard.json > ruined-yard-replayed.json
cmp ruined-yard.json ruined-yard-replayed.json
```
