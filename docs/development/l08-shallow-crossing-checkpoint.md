# L08 Shallow Crossing checkpoint

Open [Shallow Crossing](http://127.0.0.1:5173/?mode=command&arena=shallow-crossing). While paused, send the north line to X −0.9, Z −8 and the south line to X 0.9, Z 8. Advance the clock and compare the two lines in **Narrow ford** and **Wide shallows**. Both layouts use the same roster, lane endpoints and river. The narrower submerged bed creates the bottleneck.

| Layout | Discovered gates | North arrival | South arrival | Reservation released |
| --- | ---: | ---: | ---: | ---: |
| Narrow ford | 1 | 374 | 722 | 723 |
| Wide shallows | 0 | 330 | 330 | — |

The narrow result identifies a 2.24 m aperture across a 5 m section of the river. Both layouts kept at least 0.85 m continuous centre separation and their original 0.85 m two-person line spacing. Every accepted movement sweep remained traversable. A deep-water destination gave `impassable-terrain` in both cases. See `test-results/l08-terrain-gates/qualify-final.log` for tick samples, reservations and final orders.

`l08-terrain-gates-v1` derives these first axis-aligned openings from the public terrain and the infantry footprint. Candidate mouths and routes use the continuous terrain query. The existing navigation and friendly reservations handle the shared passage. The Worker, route preview and CPU fallback use the same terrain-based gate discovery. A 4,096-cell sample took 27.45 ms to discover the narrow gate and under 0.02 ms to return the cached result.

Both crossing traces and the preceding Stone Gates, Reedwater Ford, Voice Yard and Messenger Gate traces replayed byte for byte. The focused browser case sent both lines through each layout, checked exact arrival positions and restored two files per rank. See `test-results/l08-terrain-gates/replays.log`, `test-results/l08-shallow-ui/browser-first.log` and `test-results/l08-shallow-ui/browser-terrain-traffic-regression.log`.

Chrome `159.0.8154.113` on the reference Mac showed both exchanges completing in WebGL and automatic renderer settings. See `test-results/l08-terrain-gates/native-report.json` and the starting and arrival captures.

The 200-warrior workload kept the river and opposing orders fixed. With discovered gates, both groups arrived by tick 782 and the warm-tick p95 was 19.13 ms. The earlier traffic ruleset with the same terrain and no authored gate was still moving both groups at tick 860, with a warm-tick p95 of 7.55 ms. This comparison measures the cost of the different movement workload through arrival. See `test-results/l08-terrain-gates/terrain-gates-workload.log`.
