# Causeway and Ford checkpoint

The **Causeway and Ford** arena offers two ways to move the same two-person line across a river. The western timber causeway is a dry, solid embankment with a 2.6 m passage between low parapets. The eastern ford follows the real riverbed and exposes the warriors to sight and missiles. A deep channel separates the two navigable routes. The terrain reads at both camera distances and keeps the original Shallow Crossing fixtures available.

Select the formation and click the near and far ends of the same crossing to queue ordinary Move waypoints. Add a final waypoint on the north bank. Both routes start at X 0 m, Z −11 m and reform at X 0 m, Z 11 m with identical spacing and facing. The close camera shows the current footing. [Local production preview](http://127.0.0.1:4173/?mode=command&arena=bridge-and-ford&renderer=webgl).

## Measured routes

| Crossing | Arrival tick | Battle seconds | Maximum depth |
| -------- | -----------: | -------------: | ------------: |
| Timber causeway | 566 | 18.87 | 0 m |
| Shallow ford | 616 | 20.53 | 0.32 m |

Both warriors crossed using legal movement sweeps at each tick. The exact same assembly position and rank were reached. The deeper central channel rejected infantry. Low shots and sight across a parapet hit the solid timber bounds, while elevated rays cleared them. Downward projectiles distinguished a hit on the causeway ground from a hit on water. The shallow ford uses water depth and the existing terrain movement costs.

The oak planking draws 8 mm above its dry terrain support. Two meshes match the solid parapets, and the deck surface delegates mouse picking to the heightfield. The shape uses the timber reference’s plank rhythm and frame dimensions as art cues. [Environment references](../design/reference/environment/README.md).

## Verification

The scenario and terrain suite passed 10 focused checks, including the two art tests. Both headless exports replayed byte for byte. Both browser tests exercised the route buttons, inspected the model up close and reached the north bank. Formatting, scoped lint, strict type checking, and the production build passed. Logs and captures are under `test-results/overnight-2027-01-01/bridge-ford/`.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --bridge-and-ford causeway > causeway.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --bridge-and-ford ford > ford.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < ford.json > ford-replayed.json
cmp ford.json ford-replayed.json
```

The authored causeway uses solid terrain. A suspended deck with simultaneous space underneath needs the separately versioned connected-support trial tracked by L20d.
