# L09 Winter Meadow checkpoint

Open [Winter Meadow](http://127.0.0.1:5173/?mode=command&arena=winter-meadow). Select the Reed line and send it to X −4, Z −7. Select the archer to shoot toward the Hillside targets. The same meadow, force, and seed are used for dry ground, settled snow and falling snow.

| Conditions | Arrival tick | Mean arrival stamina | First-arrow deviation |
| --- | ---: | ---: | ---: |
| Dry meadow | 322 | 94.23% | 3.133 mrad |
| Settled snow | 461 | 92.79% | 3.133 mrad |
| Falling snow | 461 | 92.79% | 3.680 mrad |

Dry ground and settled snow isolate footing. Settled-snow and snowfall runs use the same full cover. The far target's last confirmed position is stamped at tick 87 in snowfall while the near target remains visible at tick 120. The archer releases at tick 211 at 45 m/s in all three drills. The same variation direction grows by the observed optical factor in falling snow. See `test-results/l09-winter/qualification.log`.

The settled depth is 20 mm. Falling snow starts from that depth and reaches 60 mm/h by tick 120. The resulting 36 m effective optical range gives 24.12 m ambient sight before facing, terrain and directional checks. Snow depth and weather agree at equal battle ticks at 1× and 4×. Pause and battle resolution freeze the weather state.

All three Winter Meadow runs and four older traces replayed byte for byte, including the rain front, Reedwater Ford, the Reed March opening, and Shallow Crossing. The matched 200-warrior workload kept every p95 below 6.5 ms over 480 warm tick samples in the tools container. See `test-results/l09-winter/replays.log` and `test-results/l09-winter/workload.log`.

The reference Mac completed all three marches in Chrome `159.0.8154.113` with WebGL and automatic renderer settings. Both camera scales showed the cover. Reduced effects removed the falling flakes while preserving the cover and fog. See `test-results/l09-winter/native-report.json`, the paired captures, and `test-results/l09-winter-ui/browser-winter-weather-final.log` for four browser cases covering the older rain and night drills as well.

The [weather design](../design/weather.md) records the provisional coefficients and contract boundaries.
