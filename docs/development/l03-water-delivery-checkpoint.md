# L03 Nile Water Delivery checkpoint

Open [Nile Water Delivery](http://127.0.0.1:5173/?mode=command&arena=water-delivery) and start the clock. At the filling yard, the camel kneels while the handler loads two 40 kg packs, then rises for the walk to the receiving yard. Change **Delivery layout** to compare the 3.8 m opening and the 4.4 m gate. In **Occupied receiving yard**, move `reed-water-yard-guard` to X 8, Z 10 after the camel arrives. Once the bay clears, the handler completes a fresh 60-tick dwell and unloads both packs together. [Design](../design/dromedary.md#nile-water-delivery) · [Battle protocol](../architecture/battle-protocol.md#pack-dromedary-delivery)

| Trial | First loaded crossing tick | X at crossing | Starts unloading | Delivery tick |
| --- | ---: | ---: | ---: | ---: |
| Loaded detour, 3.8 m opening | 541 | −10.65 m | 1,199 | 1,259 |
| Direct, 4.4 m opening | 345 | 0 m | 626 | 686 |
| Occupied receiving bay, guard ordered clear at tick 900 | 345 | 0 m | 626 | 982 |

The paired runs kept the consignment on the saddle through the approach and any wait at the receiving bay. The handler stood 2.6 m from the camel while under lead in these runs. The loaded speed reached 1.048 m/s on the earth route. On the matched dry calibration lane the empty and loaded walking ceilings were 1.35 m/s and 1.08 m/s, and the loaded animal used 25% more stamina per metre. The rig check sampled both pack sides in walking and kneeling poses against the provisional clearance envelopes.

```sh
mkdir -p test-results/l03-water-delivery
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --water-delivery occupied \
  </dev/null >test-results/l03-water-delivery/occupied.json
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  <test-results/l03-water-delivery/occupied.json \
  >test-results/l03-water-delivery/occupied-replayed.json
cmp test-results/l03-water-delivery/occupied.json \
  test-results/l03-water-delivery/occupied-replayed.json
```

The three deliveries replayed byte for byte. Fresh exports and replays of both neutral yard variants matched the traces from commit `13c760e`. The Worker produced the same faction observations as the direct session at matched ticks through pause, 1×, 2× and 4×. A standing contact froze when the camel knelt behind cover and updated when the camel stood and became visible again. On the reference Mac, Chrome with WebGL showed the wide-gate camel load and deliver, and the clock paused on the delivered scene. See `test-results/l03-water-delivery/replays.log` and `test-results/l03-water-delivery/sight-tests.log`.

All three focused browser cases passed on the final checkout. They cover normal delivery, an occupied receiving bay and the neutral Dromedary Yard. The broader browser run on an earlier build stopped after 42 passing cases. See `test-results/l03-water-delivery/browser-release.log` and `test-results/l03-water-delivery/browser-full.log`.

Final containerized verification passed formatting, lint, dependency lock, schema drift, asset validation, typecheck, 931 headless tests across 149 files and the production build. The final run verified these checks before starting replay and browser verification. Ridge and Fence passed within its existing test time limits. See `test-results/l03-water-delivery/verify-release.log`.
