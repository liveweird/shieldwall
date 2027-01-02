# L02 Quay Fire checkpoint

Open the [occupied Quay Fire drill](http://127.0.0.1:5173/?mode=command&arena=ferry-fire&ferry-layout=occupied). Move `reed-ferry-crew` to X 0, Z 8. Board and choose **Load cargo** on the Battlefield commands rail, then put `reed-landing-guard` at X −1.5, Z 8 before ignition. The ferry is moored and starts at 4.5% integrity. When the wreck forms, the crew waits aboard until the receiving shore is clear. Move the guard to X −6, Z 11 and then move the evacuated crew to X 0, Z 12. The crate stays aboard the wreck, and **Unload cargo** shows that the ferry is wrecked.

Choose **Clear** under **Evacuation landing** to run the same fire with no guard in the way. Fire damage precedes transfers on the destruction tick. The wreck retains its position and collision footprint, and each warrior retains their identity and equipment. [Dockside damage rules](../design/water-transport.md#dockside-damage-and-evacuation) · [Battle protocol](../architecture/battle-protocol.md#ferry-shuttle)

| Event | Clear landing tick | Occupied landing tick |
|---|---:|---:|
| Crew boards | 171 | 171 |
| Crate load commits | 231 | 231 |
| Shore fire ignites | 600 | 600 |
| Hull is destroyed | 843 | 843 |
| Crew evacuates | 843 | 1,264 |
| Inland Move executes | 1,451 | 1,451 |

Both crews reach Z 12 in steady morale. The occupied evacuation waits 421 ticks with no partial transfer. The guard starts clearing the landing at tick 1,251. The hull and `reed-supply-crate` remain at the mooring in both outcomes.

```sh
mkdir -p test-results/l02-fire
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --ferry-fire occupied \
  </dev/null >test-results/l02-fire/fire-occupied.json
docker compose run --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  <test-results/l02-fire/fire-occupied.json >test-results/l02-fire/fire-occupied-replayed.json
cmp test-results/l02-fire/fire-occupied.json test-results/l02-fire/fire-occupied-replayed.json
```

The tests cover destruction on the tick a boarding or load reservation would commit, blocker recovery, collision after evacuation, and enemy memory of an intact hull while destruction is hidden. Worker observations and terminal outcomes match at equal ticks after pause, 1×, 2× and 4×. The occupied Playwright case also verifies all ferry controls are disabled at the wreck and ordinary infantry movement works after evacuation. See `test-results/l02-fire/fire-evidence-final.log`, `test-results/l02-fire/integration-first.log` and `test-results/l02-fire/browser-final.log`.

Ten CLI replay comparisons matched byte for byte. They include both fire layouts, the previous passenger, cargo and Reed Shoal drills, Ember Meadow, Timber Gate and L01's strong-current ford. All five earlier ferry scenarios also produced identical fresh exports. See `test-results/l02-fire/replays.log` and `test-results/l02-fire/wreck-ticks.jsonl`.

The reference Mac ran the occupied drill in Chrome `159.0.8154.113` at 1920 × 1080 with the WebGL and automatic renderer settings. Both observed the blocked shore, evacuated after the guard moved, reached the inland destination, and reported no browser errors. See `test-results/l02-fire/native-report.json` and the `native-*-{blocked,evacuated}.png` captures.

Containerized verification passed 731 tests across 104 files. All 62 Playwright cases passed, including the occupied Quay Fire playthrough. See `test-results/l02-fire/verify.log` and `test-results/l02-fire/browser-full.log`.

The shared ferry browser check waits for cargo to reach the deck before pausing. Both Quay Fire and Reed Shoal passed twice against the extracted Fire archive with that check. See `test-results/l02-fire-final/browser-transfer.log`.
