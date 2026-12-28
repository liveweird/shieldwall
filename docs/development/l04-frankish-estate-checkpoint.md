# L04 Frankish Estate checkpoint

Open [Frankish Estate](http://127.0.0.1:5173/?mode=command&arena=frankish-estate). Move `reed-wall` to X −6, Z 3 along the west track and `reed-reserve` to X 19, Z −6 beyond the barn. Inspect `reed-wall-3` to see the retinue leader's Carolingian sword and round shield. The Hill retinue uses the existing CPU rules and terrain. [Setting and equipment](../design/frankish-estate.md)

In the fixed-seed opening, both formations reached their six places. The wall arrived at tick 311, and the reserve took the east track and arrived at tick 449. The sight check used the same scenario bounds and showed the hall occluding a warrior across it. The browser case loaded the four Frankish GLBs, showed the three estate buildings, reported fewer than 12 visible enemies at initialization, and executed a move through the real Worker. See `test-results/l04-frankish/estate-opening-final.json`, `test-results/l04-frankish/integration-final.log` and `test-results/l04-frankish/browser-final.log`.

| Seed | Outcome | Resolution tick | CPU orders | Warriors wounded |
| ---: | --- | ---: | ---: | ---: |
| 84,001 | Draw at time limit | 4,800 | 28 | 12 |
| 84,002 | Reed victory after Hill broke | 3,851 | 35 | 15 |
| 84,003 | Draw at time limit | 4,800 | 35 | 7 |

All five scheduled player orders executed in each run. Six command-line traces replayed byte for byte. They include the opening, all three Frankish battles, Cliff Hamlet and the 80-actor combined skirmish. A fresh Cliff Hamlet export also matched its earlier trace. See `test-results/l04-frankish/estate-skirmish-*.json` and `test-results/l04-frankish/replays.log`.

```sh
mkdir -p test-results/l04-frankish
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --frankish-estate skirmish 84002 \
  </dev/null >test-results/l04-frankish/estate-skirmish-84002.json
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  <test-results/l04-frankish/estate-skirmish-84002.json \
  >test-results/l04-frankish/estate-skirmish-84002-replayed.json
cmp test-results/l04-frankish/estate-skirmish-84002.json \
  test-results/l04-frankish/estate-skirmish-84002-replayed.json
```

The asset validator passed all eight GLBs. Both Frankish detail levels match the shared dimensions for the spear, sword and shield. Generating the bundle twice reproduced all four Frankish hashes, and the four Norse GLBs matched their prior bytes. See `test-results/l04-frankish/validate.log` and `test-results/l04-frankish/reproduce.log`.

Containerized verification passed 755 tests across 110 files after integration with Dromedary Yard. The focused browser run passed six cases covering Frankish Estate, the default tactical and condition drills, and both Ferry Cargo layouts. See `test-results/l04-frankish/verify-integrated.log` and `test-results/l04-frankish/review-browser.log`.

On the reference Mac, Chrome `159.0.8154.113` at 1920 × 1080 rendered the estate and the leader and executed a move with both WebGL and automatic renderer selection. The WebGL scale fixture rendered 200 observed warriors and all three buildings while the real Worker advanced 150 battle ticks at 1×. It recorded 366 frames with a 17.8 ms 95th-percentile frame interval. The formations held their positions during this rendering sample. See `test-results/l04-frankish/native-report.json`, `test-results/l04-frankish/native-scale-report.json` and the captures.
