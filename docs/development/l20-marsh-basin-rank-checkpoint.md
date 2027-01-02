# Marsh Basin Rank

Open **Marsh Basin rank**. Six Reed warriors start in three files and two ranks on the south bank. Use **Plan waypoints** to add either route with ordinary ground clicks or the coordinate fields. Choose **Issue route** to send one Move. Both paths use the original Marsh Basin terrain and finish at the same north assembly.

| Route | Ground waypoints (X, Z) | Arrival tick | Deepest wading | Visible in mid-basin |
| --- | --- | ---: | ---: | ---: |
| Firm ridge | (−5, −7.5), (−7, 0), (−5, 7.5), (0, 11) | 540 | 0 m | 0 of 50 ticks |
| Mud channel | (5, −7.5), (5, 7.5), (0, 11) | 721 | 0.32 m | 81 of 81 ticks |

Every warrior crosses on supported footing. The physical checks sample each warrior’s sweep and all 15 pair sweeps per tick. The two finished ranks have the same slots at X −0.85, 0 and +0.85, with two rows at Z 10.575 and 11.425. The stationary Hill sentry sees the exposed channel and the scrub-covered ridge screens the other approach. Sight totals are measured in the shared central band around Z 0.

## Verification

The archived browser tests pick a ground point on each route, then use the exact coordinate stops to compare the same planned Move payload. Midpoint inspection reads all six water depths, and both routes finish at the same bank. The two original Marsh Basin cases also passed. Both rank traces replayed byte for byte, and both original two-warrior traces matched the published controls. Logs are under `test-results/l20-marsh-basin-rank/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --marsh-basin-rank firm > marsh-rank.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < marsh-rank.json > marsh-rank-replayed.json
cmp marsh-rank.json marsh-rank-replayed.json
```
