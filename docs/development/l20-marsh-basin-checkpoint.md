# Marsh Basin checkpoint

The **Marsh Basin** exercise compares two foot routes through the same wetland. The firm western ridge bends around the pools behind a scrub-covered rise. The open eastern channel has a shallow mud bed. Both routes bring the same two-person line from X 0 m, Z −11 m to X 0 m, Z 11 m at 0.85 m rank spacing. Deep pools stop infantry, and the shoreline reeds and water colors distinguish the shallows from the deeper pockets.

Open **Marsh route coordinates**, choose **Plan waypoints**, and add each stop along the firm ridge or mud channel. Set **Arrival heading (degrees)** to 0 for each stop in this two-warrior drill, then choose **Issue route**. Inspect either warrior at the midpoint and compare **Water depth** in the readiness panel. The recorded sight comparison uses the stationary Hill sentry on the east edge of the basin. [Local production preview](http://127.0.0.1:4173/?mode=command&arena=marsh-basin&renderer=webgl).

| Route | Arrival tick | Battle seconds | Maximum depth | Seen by Hill at mid-basin |
| ----- | -----------: | -------------: | ------------: | ------------------------: |
| Firm ridge | 568 | 18.93 | 0 m | 0 of 36 ticks |
| Mud channel | 717 | 23.90 | 0.32 m | 53 of 53 ticks |

The sight count records whether Hill could see at least one walker within 0.8 m of the middle of the basin. A vegetation-removal control confirmed that the scrub contributes to the screen. The terrain carries the pools, wading depths and scrub mask. The extra shoreline reeds are rendered decoration.

## Verification

Chromium used the shared planner to reach both established arrival ticks and checked the two depths at fixed battle-clock checkpoints. Exact replay and browser logs are under `test-results/l25-marsh-cemetery-waypoints/`.

Twelve focused simulation tests verified actual movement sweeps, the blocked deep pools, the exposed mud route, the screened ridge and neighboring crossings. Both routes replayed exactly. Both browser tests arrived in the north assembly and measured footing at the mid-basin pause. The captured views show the water and cover from above and the wading pair up close. Formatting, scoped lint, strict type checking, and the production build passed. Evidence is under `test-results/overnight-2027-01-01/marsh-basin/`.

The matched fixture holds the sentry in place and qualifies route travel and observed sight. Combat and larger groups can be compared after this first layout.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --marsh-basin firm > firm.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --marsh-basin mud > mud.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < mud.json > mud-replayed.json
cmp mud.json mud-replayed.json
```

## Six-warrior crossing

**Marsh Basin rank** enlarges the crossing to six warriors on the same terrain. Both routes use ordinary planned Move waypoints. The firm route arrived at tick 540 with dry feet and the mud route arrived at tick 721 after wading through up to 0.32 m. [Marsh Basin Rank checkpoint](l20-marsh-basin-rank-checkpoint.md).
