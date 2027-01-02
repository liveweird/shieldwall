# L02 Ferry Cargo checkpoint

Open the [Ferry Cargo drill](http://127.0.0.1:5173/?mode=command&arena=ferry-cargo). Move `reed-ferry-crew` to X 0, Z 8, board the ferry and choose **Load cargo** on the Battlefield commands rail. Cross to the north landing, choose **Unload cargo** in the same slot, disembark and walk inland. The same 96 kg crate occupies one slot ashore or one bay aboard. The two passengers and their equipment bring the combined load to 252.7 kg against a 320 kg limit.

Choose **Occupied** under **Receiving cargo slot** to block the receiving slot with `reed-landing-guard`. After ordering unload, move the guard to X 6, Z −11. The crate stays aboard until its slot and path clear. **Cancel transfer** leaves the crate in its current location. [Water transport design](../design/water-transport.md#cargo-shuttle) · [Battle protocol](../architecture/battle-protocol.md#ferry-shuttle)

The cargo slot uses the selected crew’s observed crate and vessel. The focused browser covered one-group selection, cancellation and retry at the occupied shore, and the disabled action on a wreck. All seven affected route traces matched their archived baselines and replays. Evidence is under `test-results/l25-ferry-cargo-rail/`.

## Compared deliveries

Both trials use the same seed, two passengers and cargo ID `reed-supply-crate`. The guard is present only in the occupied layout. Both voyages preserve the crate's identity, end with the crate at `north-landing`, and let the two passengers move inland after disembarking.

| Event | Clear slot tick | Occupied slot tick |
|---|---:|---:|
| Crew boards | 171 | 171 |
| Load commits | 231 | 231 |
| Ferry docks north | 335 | 335 |
| Unload commits | 391 | 495 |
| Crew disembarks | 681 | 681 |

In the occupied trial, unloading begins waiting at tick 391 and completes at tick 495 after the guard starts moving at tick 481. The headless cases replay exactly, including traces ending during loading, crossing and the blocked unload. The Worker cases produce identical cargo states and order outcomes at equal ticks after pause, 1×, 2× and 4×.

```sh
mkdir -p test-results/l02-cargo
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --ferry-cargo occupied \
  </dev/null >test-results/l02-cargo/cargo-occupied.json
docker compose run --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  <test-results/l02-cargo/cargo-occupied.json >test-results/l02-cargo/cargo-occupied-replayed.json
cmp test-results/l02-cargo/cargo-occupied.json test-results/l02-cargo/cargo-occupied-replayed.json
```

Seven CLI replay comparisons matched exactly, covering both cargo deliveries, both passenger drills, the M3 terrain ford, an M5 combined skirmish and the L01 strong-current mounted crossing. Both original passenger scenarios also produced identical fresh exports. See `test-results/l02-cargo/replays.log`.

Container verification passed 711 tests across 100 files and the production build. The reference Mac completed the occupied cargo delivery in Chrome at 1920 × 1080 with explicit WebGL and automatic renderer selection. The crate stayed aboard while the guard blocked the slot, then reached the far bank and the crew moved inland. See `test-results/l02-cargo/verify.log` and `test-results/l02-cargo/native-report.json`.

Both focused Playwright cases passed. The clear case also disembarks and reboards the crew while the crate stays in its deck bay, then completes the delivery. See `test-results/l02-cargo/browser-focused-final.log`.

The initial hosted run passed verification and 59 of 60 browser cases. The free-animal check read mesh counters across two render frames. It now compares the inspector and mesh counts in one snapshot while the old contact is still visible as a marker. The tactical camera check also uses successive wheel steps through its existing zoom targets. Three repeated runs of each check passed in Docker. [Initial hosted run](https://github.com/liveweird/shieldwall/actions/runs/52202969553)
