# L20i Riverbank Port

Open `/?mode=command&arena=riverbank-port` in the command preview. Use **Receiving cargo slot** to compare Clear and Occupied. Stage Reed's two-person ferry crew at X 0, Z 8 and board. Choose **Load cargo** on the Battlefield commands rail and cross to the north landing. Choose **Unload cargo** in the same slot. In the Occupied layout, move the landing guard to X 6, Z −11 to clear the unloading slot. Disembark and follow the north-bank track to the warehouse frontage.

## Ground and cover

The existing cargo shuttle supplies the deck, landings, hull, payload and channel elevations. The port adds two closed timber warehouses. Each is seated at 0.25 m and rises to 3.25 m. At standing height a ray through either footprint is blocked, while a 3.30 m ray clears. Downward arrow probes hit the roof, with the original clear layouts hitting the ground at 0.25 m. The fitted rectangular solids also block a foot sweep. The [raised storehouse study](../design/reference/environment/pieces/storehouse-raised-shingle-roof-double-doors.png) guided the timber walls and broad doors.

Timber aprons cover the dry central approaches at Z −9 to −7 and Z 7 to 9. They render 8 mm above the heightfield, so the terrain remains pickable. Dry outer banks have 48 authoritative mud cells and the warehouse approaches use 12 additional earth cells for pale sand tracks. The channel's wet cells, water levels, shore slots and the occupied guard's clearance path match the original cargo drill. A foot crossing still returns `blocked/no-route`.

## Matched trials

| Layout | At tick 450 | At tick 875 |
| --- | --- | --- |
| Clear | Crate ashore at the north landing | All 96 kg ashore and two crew inland |
| Occupied | Crate aboard with `awaiting-shore` transfer | Guard clears the slot, all 96 kg ashore and two crew inland |

Both extended simulation trials return the empty ferry and both crew to the south bank by tick 1,420. Both browser trials deliver the crate, take the crew through the sand bend to the warehouse approach, and reset the same layout. The clear trial also checks both warehouses' pickable bounds, the dry aprons and formation and close views. The original ferry cargo cases passed on the preceding browser candidate. Both port cases passed again after the art review and an explicit departure check in the browser test. Local logs and captures are in `test-results/overnight-2027-01-01/riverbank-port/`.

Both port CLI traces replay byte for byte. The original clear and occupied `--ferry-cargo` traces match the pre-port runs byte for byte. To reproduce a port trace:

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --riverbank-port occupied < /dev/null > riverbank-port.json
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --replay < riverbank-port.json > riverbank-port-replayed.json
cmp riverbank-port.json riverbank-port-replayed.json
```
