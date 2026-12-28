# L05 Estimated sight checkpoint

Open the [Sight Drill](http://127.0.0.1:5173/?mode=command&arena=perception). Leave battle time paused and choose **Warrior** to see a sampled estimate for the selected archer, or **Group** to combine the four archers' sight. **Off** hides the estimate. The dotted coverage uses the observed terrain and effects for a hypothetical standing person.

The focused Worker playthrough tested both modes at tick 0, changed the camera, advanced the clock at 4×, and checked disable and restart. Turning the camera and switching modes preserved the paused tick, visible enemies and last-seen counts. The overlay's mesh stays outside picking, collisions and shadows. See `test-results/l05-sight/browser-final.log` and the group capture.

The geometry tests cover front and rear targets, a wall, terrain height, mixed group facing, routing and incapacity, observed smoke, flame lighting and visible vehicles. The estimate uses the same head and torso rays for each blocker. Changes outside its allowed observation inputs leave the result identical. Five legacy replay comparisons matched byte for byte, and the Sight Drill, Ridge and Grove, and Ember Meadow produced identical fresh exports. See `test-results/l05-sight/focused-tests.log`, `test-results/l05-sight/unit-geometry.log` and `test-results/l05-sight/replays.log`.

Integrated container verification passed 763 tests across 112 files. The final contrast and placement changes passed four focused and legacy browser cases. See `test-results/l05-sight/verify-integrated.log` and `test-results/l05-sight/contrast-browser.log`.

Chrome `159.0.8154.113` on the reference Mac showed Warrior and Group coverage at tick 0 in both WebGL and automatic renderer settings at 1920 × 1080. The sample tick, 1 or 4 observers and enemy counts remained stable while paused. See `test-results/l05-sight/native-report.json` and the native captures.

| Mode | Observers | Time to first result | Frame interval p95 |
| --- | ---: | ---: | ---: |
| Off | 0 | — | 34.2 ms |
| Warrior | 1 | 201 ms | 34.4 ms |
| Group | 100 | 1,256 ms | 33.7 ms |

The scale fixture rendered 100 friendly and 100 currently visible opposing warriors while the Worker advanced at 1×. Each mode was sampled for 2.5 seconds after its first result on the same Chrome WebGL session. See `test-results/l05-sight/native-scale-report.json`.
