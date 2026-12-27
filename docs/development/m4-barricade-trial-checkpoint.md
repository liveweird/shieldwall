# M4 Barricade Trial checkpoint

The Barricade Trial is a six-versus-six infantry skirmish against the Hill CPU. In **Approach layout**, switch between **Open ground** and **Timber barricade** to replay the same deployment. Select Reed wall and preview the prefilled destination. Issue the move, then resume to see where each line crosses.

## What the trial isolates

Both layouts use the same terrain, conditions, roster, and seed. The barricaded layout puts a 7 × 1 × 1.25 m timber obstacle across the direct lane. Its shared bounds govern infantry passage, directional sight, arrow interception, and the visible timber mesh. The approach is level at the barrier, with uneven scrub-covered shoulders on either side.

The movement comparison issues the same Reed order through the session with Hill held in place. The live comparison leaves the ordinary Hill CPU in charge. The browser checks that the two layouts preserve deployment and destination, that the barricade increases the previewed route cost, and that changing camera scale preserves the paused sight picture. Mounted obstruction remains in S25 and acoustic cover in L05.

## Results

Both seeds, 130207 and 130208, produced the same opening results. Each faction saw all six opposing infantry over the barrier. Hill issued its ordinary close-on-target command to the same point in both layouts. The terrain planner routed the unit around the east end in the barricaded layout.

| Layout | Reed arrival tick | Reed crossing X | Hill crossing tick | Hill crossing X |
| --- | ---: | ---: | ---: | ---: |
| Open ground | 379 | 0.00 m | 227 | 0.00 m |
| Timber barricade | 516 | 6.25 m | 289 | 6.25 m |

The barricade added 137 ticks, about 4.6 seconds, to the controlled Reed move. The nearest member's sampled center stayed at least 0.35 m beyond the end of the barricade as the lines passed it. Controlled projectile tests confirmed that a low shot hit the obstacle and that a higher shot reached its target above it. All eight traces reproduced exactly with the existing Rapier replay driver.

## Terrain presentation

Both layouts share a subdued grass, earth and stone palette. The colors blend across cell corners while the central crossing and rocky shoulder stay legible in the overview. Scrub uses three deterministic silhouettes within the existing vegetation batch. Ground triangles, obstacle geometry and route calculations use the same terrain as the matched trial.

Reviewed before and after captures at the overlook and close-inspection scales. On Mac Chrome, both WebGL 2 and WebGPU reported 5,184 ground vertices, two vegetation meshes and six visible enemies for both layouts. The route preview continued to report 20.2 dry-ground equivalent metres in the open layout and 27.1 with the barricade. The containerized Barricade, arena-art and Cliff Hamlet browser checks passed.

## Reproduce the checks

```sh
docker compose run --build --rm tools pnpm verify
docker compose run --build --rm browser pnpm test:browser tests/browser/barricadeTrial.spec.ts
docker compose run --build --rm -T tools \
  pnpm exec tsx scripts/qualification/barricade.ts --report
docker compose run --build --rm -T tools \
  pnpm exec tsx scripts/qualification/barricade.ts --layout barricaded --trace live > barricade.json
docker compose run --build --rm -T tools \
  pnpm exec tsx packages/simulation/src/headless.ts --replay < barricade.json
```
