# L06 Messenger Gate checkpoint

Open [Messenger Gate](http://127.0.0.1:5173/?mode=command&arena=messenger-gate). Try moving the recipient line to X 4, Z −10 by voice. The line is beyond the commander's speaking range. Choose **Courier** and issue the same move. The runner heads through the gate and the line keeps its current order until receipt. After a successful delivery, select the runner and move toward X 0, Z 7.5 to bring them back to the command post.

| Exercise | Order transport | Outcome |
| --- | --- | --- |
| Clear | Runner leaves at tick 1 and enters the gate at tick 128 | Delivered at 289. The line moves from 290 |
| Clear voice comparison | Voice fails at tick 30. Runner departs at 41 | Delivered at 329. The line moves from 330 |
| Guarded | Runner enters the gate at tick 128. A spear wounds the runner at 180 | Incapacity ends delivery at 258. The line holds |

The seed, geometry and Reed participants match between clear and guarded runs. The guarded version adds the Hill spearmen at the gate. Their starting Engage order uses the normal visibility, strike and condition systems. The simulation resolves the runner's incapacity before receipt.

See `test-results/l06-courier/qualify-final.log` for tick samples, the wound event and the final recipient orders. The fixed-tick projection retains the same rendezvous throughout a dispatch. Exact command-line recordings and four Voice Yard predecessor comparisons are in `test-results/l06-courier/replays.log`.
