# L02 Reed Shoal checkpoint

Open [Reed Shoal](http://127.0.0.1:5173/?mode=command&arena=ferry-route). Move `reed-ferry-crew` to X 0, Z 15 and board. Use **Load cargo** on the Battlefield commands rail, then choose **Cross to other landing**. The ferry follows the marked east channel around the shallow ground, turns at the waypoints and aligns with the far berth. Use the same cargo slot to unload and reload the crate. Cross back to repeat the turns in reverse. [Water transport rules](../design/water-transport.md#reed-shoal-channel) · [Battle protocol](../architecture/battle-protocol.md#ferry-shuttle)

The direct line runs over a shoal with approximately 0.2 m of water. The shuttle needs 0.75 m across its full footprint. The authored course goes through X 7, Z 10 and X 7, Z −10. Both turns and both berths have room for the conservative full-turn square. The shuttle sails at 2.4 m/s and turns in place at 90° per second. The crew and the 96 kg crate stay in separate deck slots while the vessel rotates.

```sh
mkdir -p test-results/l02-route
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --ferry-route \
  </dev/null >test-results/l02-route/reed-shoal.json
docker compose run --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  <test-results/l02-route/reed-shoal.json >test-results/l02-route/reed-shoal-replayed.json
cmp test-results/l02-route/reed-shoal.json test-results/l02-route/reed-shoal-replayed.json
```

## Verification

The focused checks reject the direct sweep through the shoal, verify each authored leg and turn, and exercise an occupied turn that resumes after the obstruction clears. The full round trip and traces ending inside both turns replay exactly. Equal ticks across 1×, 2× and 4× preserve the route, crew, cargo and terminal outcomes after pause. The narrow browser layout exercises the loaded round trip and captures the turn. See `test-results/l02-route/integration-first.log`, `test-results/l02-route/route-session.log` and `test-results/l02-route/browser-rerun.log`.

| Event | Battle tick |
|---|---:|
| Load at the south landing commits | 231 |
| Dock north | 807 |
| Unload north | 931 |
| Reload north | 1,021 |
| Dock south | 1,597 |
| Unload south | 1,691 |
| Crew disembarks | 1,751 |

Each crossing takes 546 ticks from its scheduled start, including turns and berth alignment. Eight CLI replay comparisons matched byte for byte. They cover the Reed Shoal round trip, both passenger drills, both cargo drills, and the M3 terrain ford, an M5 combined skirmish and the L01 strong-current mounted crossing. All four earlier ferry scenarios also produced identical fresh exports. See `test-results/l02-route/replays.log`.

The reference Mac ran both loaded crossings in Chrome at 1920 × 1080 with explicit WebGL and automatic renderer selection. Both runs observed the outbound and return turns, unloaded the same crate and walked the crew inland. See `test-results/l02-route/native-report.json` and the turn captures.

Containerized verification passed 721 tests across 102 files. The full browser run passed 60 cases and exposed a timing issue in the Reed Shoal check. The check now waits for the cargo to reach its destination before pausing and records the rendered turn state as it occurs. The corrected round trip passed all three repeats. See `test-results/l02-route/verify.log`, `test-results/l02-route/browser-full-qualified.log` and `test-results/l02-route/browser-route-qualified.log`.
