# Crossroads Inn checkpoint

Crossroads Inn is a separate 24-warrior arena with a roadside inn, a stable, and a covered well inside a fieldstone yard. The Reed line can advance along the main road or pass through the stable yard to the same junction. The road has room for a rank and a clear sight line from Hill’s archers. The yard screens the approach behind the inn and puts the rank through two measured openings.

Play the seed `130224` fixture under **Crossroads Inn** in the arena selector. Select **Reed line** and open **Crossroads Inn route coordinates**. For the main road, enter X 0 m, Z 5.5 m and choose **Issue move**. For the stable yard, choose **Plan waypoints** and add (11.4, −16), (11.4, −10), (11.8, 4.1), and (0, 5.5) in X/Z order. Choose **Issue route**. Use **Overlook** to inspect the approaches or select a warrior inside the yard and choose **Close inspection** to see the posts at route height. [Local production preview](http://127.0.0.1:4173/?mode=command&arena=crossroads-inn&renderer=webgl).

## Physical layout

The terrain has a 48 × 52 m footprint with a shallow rise behind the junction. The inn and stable are solid. The covered well reaches the same height as its 0.95 m obstacle. Wall segments and four individual piers use the same bounds for rendering, obstacle sweeps, sight and projectile queries. The southern and northern clear widths are 3.10 m and 3.50 m. The piers stop a low ray across the wall and leave elevated sight above them. The placement takes its cues from the fieldstone assembly studies and the measured wall and pier design. [Environment references](../design/reference/environment/README.md).

## Verification

- Chromium issued a standard Move for the road and a single Move with three queued stops for the yard. The active CPU yard case reached the far side of the north opening. The complete controlled yard arrival is measured below. Evidence is under `test-results/l20-crossroads-move/`.
- The controlled simulation brought all six Reed warriors through both yard openings and reformed at the junction at tick 1449. It checked the crossing X positions and absence of obstacle penetration at each tick. The direct road also arrived in rank. Both controlled runs replayed exactly.
- The two CPU-enabled traces ran to tick 1500 and replayed byte for byte. The scripted opening records passage under opposition. Completeness of the six-warrior rank was measured in the controlled run with the opposing line holding.
- Both browser cases accepted and executed the intended route. The yard case followed the group through the southern gate, paused inside the yard and switched to high-detail inspection. The tests captured the approach from above and the stable and exit piers at warrior height.
- Three scenario tests, five fieldstone mesh tests, formatting, scoped lint, strict type checking, and the production build passed. Evidence is under `test-results/overnight-2027-01-01/crossroads/` and `test-results/overnight-2027-01-01/fieldstone/`. This qualifies the 24-warrior arena. Larger battles and sustained GPU performance are outside these measurements.

Export both openings and replay each trace in the container.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --crossroads-inn road > road.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --crossroads-inn yard > yard.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < yard.json > yard-replayed.json
cmp yard.json yard-replayed.json
```
