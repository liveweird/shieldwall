# L02 Midchannel Rescue

[Midchannel Rescue](http://127.0.0.1:5173/?mode=command&arena=ferry-rescue) compares a loaded shuttle's intact crossing with an underway failure. A relief ferry reaches the wreck on a marked parallel approach. The two stranded warriors move to the relief deck together and keep their original group. The operator keeps command of the relief ferry and returns them to shore. The supply crate stays aboard the disabled hull.

## Matched trials

All three runs use seed `92005`. The shuttle crossing is issued at tick 260 after the two-person group boards and loads the 96 kg crate. The relief operator weighs 78.35 kg with equipment. The two rescued warriors bring the total relief load to 235.05 kg against a capacity of 320 kg. They occupy three distinct deck slots.

| Trial | Shuttle crossing | Alongside | Crew transferred | Relief docked | Rescued crew ashore |
| --- | ---: | ---: | ---: | ---: | ---: |
| `intact` | Arrived 335 | | | | |
| `disabled` | Cancelled 298 | 418 | 530 | 588 | 711 |
| `occupied` | Cancelled 298 | 418 | 530 | 588 | 794 |

The intact shuttle disembarks its crew at tick 501. Both disabled variants stop at the shuttle's last legal pose near Z 0. In the occupied variant, the guard starts clearing the receiving shore at tick 771. The rescued group leaves once both paths and slots clear. The operator stays on the relief deck and the rescued group can move inland.

## Reproduce the drill

```sh
mkdir -p test-results/l02-underway-rescue
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --ferry-rescue occupied \
  > test-results/l02-underway-rescue/occupied.json
docker compose run --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  < test-results/l02-underway-rescue/occupied.json \
  > test-results/l02-underway-rescue/occupied-replay.json
cmp test-results/l02-underway-rescue/occupied{,-replay}.json
```

The three new trials and seven archived passenger, cargo, Reed Shoal and Quay Fire traces replayed byte for byte. The session tests cover swept collision with an empty hull, blocked and cancelled rescues, over-capacity rejection, loss of relief authority, exclusive navigation and disembark orders, observation memory, and equal-tick 1× and 4× results. The occupied trial replays at checkpoints before loss, while stranded, during transfer and after landing. Container verification passed 900 tests in 142 files and built the production bundle. See `test-results/l02-underway-rescue/replays-final.log` and `verify.log`.

Play the same drill through the real Worker at `?mode=command&arena=ferry-rescue`. Both browser regression shards passed all 84 tests before the final rescue-only hull sweep refinement. The final focused browser check boards both groups, completes the crossing and rescue, lands the crew and moves it inland while the crate remains aboard the wreck. See `test-results/l02-underway-rescue/browser-shard-1.log`, `browser-shard-2.log` and `browser-rescue-final.log`.

Native Chrome `159.0.8154.113` ran the occupied trial at a 1920 × 1080 viewport on WebGL 2 and WebGPU. Both runs held the rescued group aboard until the shore cleared, moved it inland and kept the crate visible aboard the wreck. See `test-results/l02-underway-rescue/native-report.json` and the alongside, blocked and ashore captures beside it.

[Underway rescue design](../design/ferry-underway-loss.md) · [Battle protocol](../architecture/battle-protocol.md#ferry-shuttle)
