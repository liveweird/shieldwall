# Knight’s Tower checkpoint

Knight’s Tower adds a fortified working courtyard around the existing Watchtower companies’ fighting deck. The north gate has a 3.2 m opening. Inside, a covered well and solid storehouse leave room to reform in front of the tower. The north doorway leads to the covered room at ground level. The stair on the south side reaches the fighting deck at Y 3 m. The existing watchtower scenarios retain their original bounds and routes.

Use **Issue move** at each destination in the table and let both warriors arrive before giving the next order. Select **Ground** for the courtyard and tower room. Select **Raised platform** for the fighting deck. The return move uses the courtyard coordinates on **Ground**. You can also click open ground or a clear part of the visible deck. [Local production preview](http://127.0.0.1:4173/?mode=command&arena=knights-tower&renderer=webgl).

| Stage | Arrival tick | Group center |
| ----- | -----------: | ------------ |
| Courtyard | 183 | X 0 m, Y 0 m, Z 7 m |
| Covered room | 308 | X 0 m, Y 0 m, Z 0.6 m |
| Fighting deck | 1604 | X −0.75 m, Y 3 m, Z 0 m |
| Return to courtyard | 2873 | X 0 m, Y 0 m, Z 7 m |

Both warriors entered through the measured courtyard and room openings. They kept clearance from the stone walls, climbed single file, and recovered their 0.9 m spacing in the courtyard. The yard and tower use the existing fieldstone pieces with flush joints. The storehouse roof ends at its solid 3.2 m cover boundary, and the covered well matches its obstacle. The route preview bends around the ground side of the solid stair on entry and exit. [Environment references](../design/reference/environment/README.md).

The six-warrior exercise qualifies the same route with a two-file company and different guard positions on the east deck. [Knight’s Tower rank](l20-knights-tower-rank-checkpoint.md).

## Verification

Browser tests confirmed the four arrivals at the established ticks with ordinary Move. A primary click on the west side of the deck issued an ordinary Move at Y 3 m in Chromium. The exact headless trace still matches the earlier release and its own replay. Evidence is under `test-results/l20-knights-tower-move/`.

Seventeen scenario tests qualified the new layout and neighboring Watchtower cases. The review added a rendered cover check and verified that the two ground-side route previews clear the solid stair. The 20-case retest covered those changes, sight estimates and route preview. The exact round trip replayed byte for byte, and the earlier Watchtower companies trace matched before and after the new fixture. The browser completed all four stages, checking the visible gateway, well and storehouse, and captured both camera distances. Formatting, scoped lint, strict type checking and the production build passed. Evidence is under `test-results/overnight-2027-01-01/knights-tower/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --knights-tower > knights-tower.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < knights-tower.json > knights-tower-replayed.json
cmp knights-tower.json knights-tower-replayed.json
```
