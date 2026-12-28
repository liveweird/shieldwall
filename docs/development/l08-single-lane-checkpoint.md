# L08 Shallow Crossing single lane

Open [Shallow Crossing in Single lane](http://127.0.0.1:5173/?mode=command&arena=shallow-crossing&crossing-layout=single). While paused, send the north line to X −0.9, Z −8 and the south line to X 0.9, Z 8. The 0.80 m bed makes both friendly lines compress before exchanging banks and reforming.

| Layout | Discovered gates | North arrival | South arrival | Reservation released |
| --- | ---: | ---: | ---: | ---: |
| Narrow ford | 1 | 374 | 722 | 723 |
| Wide shallows | 0 | 330 | 330 | — |
| Single lane | 1 | 446 | 863 | 864 |

The Single lane detector found a 0.74 m aperture centered at X 0.40 through the river. Walking that centerline succeeded. Sweeps offset 0.10 m to either side were impassable. The horse and dromedary profiles gave impassable centerline sweeps and no detected gate. Both friendly groups returned to two files. The minimum continuous warrior separation was 0.826 m, and every accepted movement sweep remained traversable.

`l08-terrain-gates-v2` accepts a single-center bottleneck when at least one sampled row has one valid center, that center has continuous travel through the neck, and each bank opens to a uniquely connected broader span. The authoritative session, faction route preview and CPU fallback share the gate policy. See `test-results/l08-single-lane-proof/profile-probe-final.log` and `test-results/l08-single-lane-proof/qualification-second.log`.

Chrome `159.0.8154.113` on the reference Mac completed the exchange with WebGL and automatic renderer settings. The 200-warrior workload recorded both arrivals by tick 923 and a 9.06 ms warm-tick p95 over 1,000 samples. In the matched earlier traffic ruleset, both groups were blocked at the end of the run. See `test-results/l08-single-lane-proof/native-report.json` and `test-results/l08-single-lane-proof/workload.log`.

Pass `--shallow-crossing single` to record the drill. Single lane, Narrow ford, Wide shallows, Raised Deck and Clearance Trial replayed byte for byte. See `test-results/l08-single-lane-proof/replays-final.log`.
