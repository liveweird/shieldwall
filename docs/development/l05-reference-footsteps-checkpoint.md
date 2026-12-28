# L05 Reference footsteps checkpoint

Open [Listening Yard](http://127.0.0.1:5173/?mode=command&arena=listening-yard), leave the clock paused and select **Reference footsteps** with **Warrior** or **Group**. Use **Overlook** to inspect the violet grid. Repeat at the starting position in **Heavy rain**. Weather shortens the reference-footstep range and removes samples behind cover. The amber direction markers still show actual reports when detected and enabled.

The estimator samples the same authoritative hearing predicate using owned conscious infantry poses and public terrain, geometry and weather. Its inputs describe hypothetical footsteps and the selected friendly listeners. A two-metre world grid coarsens to at most 1,024 samples. The group overlay shows the union of individual listeners. Each frame has one bounded estimate work budget and at most one coverage mesh.

The focused simulation, sight and listening suite passed 18 tests. It checks matching geometry ray endpoints and threshold behavior, rain, facing, walls and ridges, group coverage, privacy, immutability and work bounds. Four original Listening Yard traces and four earlier battle traces replayed byte for byte. Fresh exports of all four Listening Yard exercises also matched the original bytes. See `test-results/l05-hearing/focused-tests-final.log` and `test-results/l05-hearing/replays.log`.

Chrome `159.0.8154.113` on the reference Mac showed 136 samples in quiet conditions and 74 in heavy rain, with the same paused scout and zero enemy contacts. WebGL and automatic renderer settings produced the same counts. See `test-results/l05-hearing/native-report.json` and the four native captures.

| Mode | Listeners | Samples | Time to first result | Frame interval p95 |
| --- | ---: | ---: | ---: | ---: |
| Off | 0 | 0 | — | 25.5 ms |
| Warrior | 1 | 52 | 189 ms | 25.2 ms |
| Group | 100 | 134 | 2,144 ms | 25.1 ms |

The workload used the real Worker at 1× with 100 owned and 100 currently visible opposing warriors, a solid screen and a sampled ridge. Frame intervals come from a 2.5-second window after each mode reached its first result in Chrome WebGL. See `test-results/l05-hearing/native-scale-report.json`.
