# S26 draft transport checkpoint

Open the [draft transport drill](http://127.0.0.1:5173/?mode=command&arena=draft-transport). Select the driver, choose **Harness horse** and advance battle time. Enter X 0, Z −10 and choose **Issue move** to follow the authored route. Click open ground to drive to another reachable destination. **Hold position** brakes the team. **Unharness** stops and releases it when the driver has a clear place to step down.

The vehicle, load and route selectors restart the same initial trial. The cart has two wheels and the heavier carriage has four. The horse, driver and vehicle keep separate poses and condition, and the driver's group supplies the assembly's orders. In the fire yard, park the team and let the fire run to see cargo damage, release and the resulting wreck. [Design and historical references](../design/draft-transport.md) · [Battle protocol](../architecture/battle-protocol.md#draft-transport).

## Fixed-seed results

The route trials use seed 77261. Harnessing completes at tick 61 and the move executes at tick 76. The destination marker is the lead horse's position. Peak speed is the simulated draft team's ground speed.

| Vehicle | Cargo | Route | Peak speed | Outcome |
| --- | ---: | --- | ---: | --- |
| Cart | 0 kg | Level lane | 2.04 m/s | Arrived at tick 400 |
| Cart | 120 kg | Level lane | 1.82 m/s | Arrived at tick 432 |
| Cart | 120 kg | Muddy 19% grade | 1.82 m/s | Arrived at tick 1079 |
| Cart | 120 kg | 2.76 m gate | 1.82 m/s | Arrived at tick 432 |
| Carriage | 180 kg | Level lane | 1.53 m/s | Arrived at tick 493 |
| Carriage | 180 kg | 2.76 m gate | 0 m/s | No route for the wider team |

In the fire yard, the stationary team released at tick 100 and the cart became a wreck at tick 1207. The wreck blocked movement with a lower sight profile and still accounted for all 120 kg of cargo, whose condition had fallen to 1.2% by tick 1800.

Focused scenarios check competing claims, mounting conflicts, braking and rejected turns, a detour around a parked wagon, and release when the driver's landing is occupied. Sight tests verify that an intact carriage screens warriors and animals from the first observation. Other tests compare parked and remembered obstacles and verify identical traces at equal ticks after pausing and running at 1×, 2× and 4×.

Container verification passed 639 tests in 86 files and built the production bundle. Seven draft traces and four archived free-animal and mounted traces reproduced byte-for-byte, including both factions' observations and the final vehicle and harness state in the draft runs. The fire trace also checks the sentry retains an independent injury record. Full logs are in `test-results/s26-final-verify.log` and `test-results/s26-final-replays.log`.

The full browser suite passed all 52 cases. The draft checks used the actual Worker and WebGL renderer to harness, drive, stop and unharness, switch vehicle profiles, and observe a wreck. Native Chrome on macOS confirmed the loaded cart reached the marker. The full log and captures are in `test-results/s26-final-browser-suite.log` and `test-results/s26-final-browser-artifacts/`.

## Repeat the headless trials

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --draft cart empty lane
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --draft cart loaded grade
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --draft carriage loaded gate
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --draft cart loaded fire
```

Pipe any resulting trace into the headless runner with `--replay`. Check the timed orders, both factions' final observations, and the vehicle and harness snapshots at the same tick.
