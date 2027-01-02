# L02 passenger ferry checkpoint

Open the [Ferry drill](http://127.0.0.1:5173/?mode=command&arena=ferry). Select `reed-ferry-crew`, move to X 0, Z 8 on the south bank and choose **Board ferry** on the Battlefield commands rail. Resume time, wait for the manifest, then use **Cross to other landing**. Once docked, use **Disembark** and move inland. To return, stage at X 0, Z −8 and use the same commands in the opposite direction. The Ferry panel shows the current phase and landing.

Choose **Occupied** under **Receiving landing** for the same crossing with four friendly guards on the north landing. Disembark stays pending while the group is aboard. Select `reed-landing-guard` and move to X 6, Z −11. The waiting transfer commits once its receiving paths and slots clear. Use **Cancel transfer** on the command rail to release a boarding reservation or stay aboard during a pending disembark. Select the passenger group alone to control the ferry. [Water transport rules](../design/water-transport.md) · [Battle protocol](../architecture/battle-protocol.md#ferry-shuttle)

## Matched round trips

Both cases use the same fixed seed and scheduled commands up to the blocked landing. An ordinary Move across the channel reaches `blocked` with `no-route`. Each ferry transfer retains the original three passenger IDs, group revision and equipment. All three finish inland at Z 12 after walking off the ferry on the south bank.

Chromium used the shared rail for both crossings and brought the three passengers back to the south landing at Z 8 m. The occupied browser case cancelled a pending disembark, confirmed that the group stayed aboard, and retried the order. The retry completed after the guards cleared the landing. Evidence is under `test-results/l25-ferry-cross-cancel-rail/`.

| Event | Clear landing tick | Occupied landing tick |
|---|---:|---:|
| South boarding commits | 171 | 171 |
| Ferry docks north | 275 | 275 |
| North disembark commits | 331 | 438 |
| North boarding commits | 901 | 901 |
| Ferry docks south | 1,005 | 1,005 |
| South disembark commits | 1,061 | 1,061 |

The occupied case enters its waiting phase at tick 331. The guard starts moving at tick 411. At tick 438 the entire passenger group disembarks in one commit.

Run the headless drill and replay its result in Docker:

```sh
mkdir -p test-results/l02-ferry
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --ferry occupied \
  </dev/null >test-results/l02-ferry/ferry-occupied.json
docker compose run --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  <test-results/l02-ferry/ferry-occupied.json >test-results/l02-ferry/ferry-occupied-replayed.json
cmp test-results/l02-ferry/ferry-occupied.json test-results/l02-ferry/ferry-occupied-replayed.json
```

The focused checks cover exact replay during boarding, crossing and blocked unloading, plus the complete round trips. Worker observations and command outcomes match at equal ticks after pause at 1×, 2× and 4×. The tests also exercise competing boarding claims, cancellation, battle end, the effect of ammunition on capacity, routing during transfers, and a shallow spot inside the hull footprint. The 19 focused tests and strict typecheck passed. Their log is `test-results/l02-ferry/integration.log`.

Fourteen CLI comparisons matched byte for byte. They cover both ferry round trips, M3 terrain and weather fords and Timber Gate, the M5 24-, 80- and 200-actor combined skirmishes and loaded cart, and five L01 foot and mounted traces. See `test-results/l02-ferry/replays.log`.

Container verification passed format, lint, dependency lock, schema drift, asset validation, strict typecheck, 698 tests across 98 files, and the production build. See `test-results/l02-ferry/verify.log`.

Both focused Playwright cases passed. The reference Mac ran the occupied landing at 1920 × 1080 in Chrome with explicit WebGL and automatic renderer selection. In both runs the three passengers waited aboard, disembarked after the guard moved, and reached the inland destination. See `test-results/l02-ferry/browser-focused.log` and `test-results/l02-ferry/native-report.json`.

All 58 browser cases passed locally in 16.9 minutes. The static release archive passed its six general smoke tests and both ferry tests. On the exact passenger commit, GitHub's verification job passed and its browser job reached the 20-minute limit. The browser job now has 30 minutes for the same suite. [Hosted run](https://github.com/liveweird/shieldwall/actions/runs/52199787024)

This checkpoint covers passenger transport. Cargo, turns and longer water routes, and vessel damage and loss remain under L02 in the [backlog](../../tasks/todo.md#later-milestones).
