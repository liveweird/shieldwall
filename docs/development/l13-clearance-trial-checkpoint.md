# L13 Clearance Trial checkpoint

Open [Clearance Trial](http://127.0.0.1:5173/?mode=command&arena=clearance-trial). Select a spear, sword or axe group and choose **Engage nearby**. Compare **Open ground**, **Side posts** and **Axe lane open**. The third layout removes only the axe post. Positions, seed and equipment stay matched.

| First strike | Tick | Open ground | Side posts | Axe lane open |
| --- | ---: | --- | --- | --- |
| Sword | 9 | Hit | Hit | Hit |
| Spear | 11 | Hit | Hit | Hit |
| Axe | 13 | Hit | Obstructed | Hit |

The axe's first obstruction intersected the side post at X 8.65, Y 0.749, Z 0.569. Each layout produced identical traces at tick 150 under 1× and 4× scheduling. Three new traces replayed byte for byte alongside earlier Winter Meadow and Shallow Crossing traces. See `test-results/l13-clearance/qualification-equal-ticks.log` and `test-results/l13-clearance/replays-first.log`.

The 200-warrior workload used 100 matched pairs across all three weapons. Each ruleset published 1,344 observed impacts over 180 warm tick samples. The p95 measured 5.02 ms for the earlier terrain ruleset and 4.44 ms for the clearance ruleset in that run. See `test-results/l13-clearance/workload-first.log`.

The [weapon clearance design](../design/weapon-clearance.md) records the current path, ordering and deferred combat candidates.
