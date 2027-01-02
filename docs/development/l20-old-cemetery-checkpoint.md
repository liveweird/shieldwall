# L20g Old Cemetery

Open [Old Cemetery locally](http://127.0.0.1:4173/?mode=command&arena=old-cemetery). Select the Reed churchyard line and choose **Plan waypoints**. Use **Cemetery route coordinates** to find each stop. Set **Arrival heading (degrees)** to 0 at each stop and choose **Issue route**. Both paths enter the 2.8 m south gate and assemble at X 0, Z 5. The west path passes behind the chapel. The shorter east path comes into view of the Hill sentry.

## Geometry and evidence

The 32 × 32 m yard has a flat 0.24 m grade, a closed chapel, eight individual grave slabs, an intact fieldstone perimeter and sparse outside trees. The chapel reaches Y 4.44 m. Its closed oak doorway, slate roof and stone walls fill the same solid the simulation uses. The slabs reach Y 0.67 or 0.80 m. The fitted art uses one visible shadow-casting batch with separate pickable boxes. The wall and gate treatment draws on the committed [fieldstone and tree studies](../design/reference/environment/README.md).

| Approach | Arrival tick | Midway ticks visible to the Hill sentry |
| --- | ---: | ---: |
| Chapel path | 631 | 0 of 22 |
| Grave aisle | 541 | 21 of 21 |

Both two-warrior ranks stay physically legal, reach the same destination and retain 0.85 m spacing. A foot sweep and 0.55 m arrow across a measured grave hit the stone, while a 1.86 m arrow and standing eye ray clear it. A ray and arrow at that height hit the chapel and perimeter, and the same tests clear the gate opening. The west standing sight line returns when the chapel footprint is removed in the control.

The browser paused both routes in the central section at fixed battle-clock checkpoints. Reed saw no Hill contact on the west path and one visible sentry on the east path. Both resumed to the same assembly point at the established arrival ticks. Captures include the overlook and close views. Verification logs and captures are in `test-results/l25-marsh-cemetery-waypoints/` and `test-results/overnight-2027-01-01/old-cemetery/`.

Both CLI traces replay byte for byte. The original Abandoned Village lane and yard runs match the pre-cemetery baselines. To reproduce the grave aisle:

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --old-cemetery graves < /dev/null > old-cemetery.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < old-cemetery.json > old-cemetery-replayed.json
cmp old-cemetery.json old-cemetery-replayed.json
```
